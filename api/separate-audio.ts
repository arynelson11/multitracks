import type { VercelRequest, VercelResponse } from '@vercel/node';
import Replicate from 'replicate';
import { createClient } from '@supabase/supabase-js';
import { verifyActiveUser } from './_lib/auth.js';
import { applyCors } from './_lib/cors.js';
import { PLAN_LIMITS, getQuotaBonus, getUserPlan } from './_lib/plan.js';
import { DEMUCS_VERSION } from './_lib/aiCost.js';
import { MVSEP_MODELS, createMvsepSeparation, mvsepToken, separationEngine, type SeparationStems } from './_lib/mvsep.js';
import { copyToNeutralName } from './_lib/neutralCopy.js';

// Copiar o áudio e pedir a separação pra MVSEP pode levar alguns segundos.
export const config = { maxDuration: 60 };

// Todo plano separa em 2, 4 ou 6 faixas. O app novo oferece só 4 e 6 ao Livre;
// o servidor aceita 2 também, pra o app de computador antigo seguir separando
// (decisão D2 da Parte 3). O que segura o custo é a cota do mês (PLAN_LIMITS).
const VALID_STEM_COUNTS = new Set([2, 4, 6]);

// Coluna que não existe: 42703 no Postgres, PGRST204 no PostgREST (cache do schema).
// Quer dizer que db/supabase_admin_custos.sql ainda não rodou.
function isMissingColumn(e: { code?: string } | null): boolean {
    return !!e && (e.code === '42703' || e.code === 'PGRST204');
}

// Trabalho começado, com o que a tabela predictions guarda pro custo de IA.
type StartedJob = { prediction: { id: string; status: string }; model: string; version: string };

async function startOnMvsep(token: string, audioUrl: string, stems: SeparationStems, publicPrefix: string): Promise<StartedJob> {
    const neutralUrl = await copyToNeutralName(audioUrl, publicPrefix);
    const prediction = await createMvsepSeparation({ token, audioUrl: neutralUrl, stems });
    const { model, version } = MVSEP_MODELS[stems];
    return { prediction, model, version };
}

async function startOnReplicate(token: string, audioUrl: string, stems: SeparationStems): Promise<StartedJob> {
    const model = stems === 6 ? 'htdemucs_6s' : 'htdemucs';
    const input: Record<string, string> = { audio: audioUrl, model_name: model };
    if (stems === 2) input.two_stems = 'vocals';
    const prediction = await new Replicate({ auth: token }).predictions.create({ version: DEMUCS_VERSION, input });
    return { prediction, model, version: DEMUCS_VERSION };
}

// O motor escolhido separa; se a MVSEP recusar ou estiver fora, o Replicate assume
// e o usuário nem percebe (decisão de 2026-12-20).
async function startSeparation(audioUrl: string, stems: SeparationStems, publicPrefix: string, replicateToken: string): Promise<StartedJob> {
    const token = separationEngine() === 'mvsep' ? mvsepToken() : null;
    if (token) {
        try {
            return await startOnMvsep(token, audioUrl, stems, publicPrefix);
        } catch (e) {
            console.error('[separate-audio] MVSEP nao separou, segue no Replicate:', e instanceof Error ? e.message.slice(0, 250) : 'erro');
        }
    }
    return startOnReplicate(replicateToken, audioUrl, stems);
}

function getAllowedAudioPrefix(): string | null {
    const raw = process.env.VITE_R2_PUBLIC_URL || process.env.R2_PUBLIC_URL;
    if (!raw) return null;
    return raw.replace(/\/+$/, '') + '/';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
    applyCors(req, res, 'POST,OPTIONS');
    if (req.method === 'OPTIONS') { res.status(200).end(); return; }
    if (req.method !== 'POST')    { res.status(405).json({ error: 'Method Not Allowed' }); return; }

    const supabaseUrl    = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const replicateToken = process.env.REPLICATE_API_TOKEN;
    const allowedPrefix  = getAllowedAudioPrefix();
    if (!supabaseUrl || !serviceRoleKey || !replicateToken || !allowedPrefix) {
        res.status(500).json({ error: 'Server misconfigured' });
        return;
    }

    // Conta bloqueada pelo admin não separa (403 com a frase de BLOCKED_MESSAGE).
    const auth = await verifyActiveUser(req);
    if (!auth.ok) { res.status(auth.status).json({ error: auth.error }); return; }

    const audioUrl: unknown = req.body?.audioUrl;
    // Sem stemCount no pedido vale 4. Com ele, só o número 2, 4 ou 6: texto, null
    // ou outro número é recusado aqui, antes da cota. Sem trava de faixas por
    // plano, esta é a única guarda das faixas no Livre.
    const stemCount: unknown = req.body?.stemCount === undefined ? 4 : req.body.stemCount;
    if (typeof audioUrl !== 'string' || !audioUrl.startsWith(allowedPrefix)) {
        res.status(400).json({ error: 'audioUrl must be hosted on our storage' });
        return;
    }
    if (typeof stemCount !== 'number' || !VALID_STEM_COUNTS.has(stemCount)) {
        res.status(400).json({ error: 'stemCount must be 2, 4 or 6' });
        return;
    }
    const requestedStems = stemCount as SeparationStems;

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Admin não tem cota.
    if (!auth.isAdmin) {
        // Plano efetivo: cancelado vale até plan_expires_at, depois é Livre.
        let plan: string;
        try {
            plan = await getUserPlan(supabase, auth.userId);
        } catch (e) {
            console.error('[separate-audio] profile lookup failed:', e instanceof Error ? e.message : 'erro');
            res.status(500).json({ error: 'Profile lookup failed' });
            return;
        }

        // Cota extra do mês dada pelo admin soma no limite. Se a leitura falhar,
        // separa com o limite do plano: a leitura nova nunca derruba a separação.
        let bonus = 0;
        try {
            bonus = await getQuotaBonus(supabase, auth.userId);
        } catch (e) {
            console.warn('[separate-audio] cota extra nao lida, segue com o limite do plano:', e instanceof Error ? e.message.slice(0, 200) : 'erro');
        }
        // Plano desconhecido conta como Livre, como a ficha do admin. Object.hasOwn
        // pra um nome como "constructor" não virar um limite que não é número.
        const limit = (Object.hasOwn(PLAN_LIMITS, plan) ? PLAN_LIMITS[plan] : PLAN_LIMITS.free) + bonus;

        const { data: consumed, error: rpcErr } = await supabase
            .rpc('consume_separation_token', { p_user_id: auth.userId, p_limit: limit });

        if (rpcErr) {
            console.error('[separate-audio] consume_token rpc failed:', rpcErr.message);
            res.status(500).json({ error: 'Quota check failed' });
            return;
        }
        if (consumed !== true) {
            // A cota é por mês civil (horário de Brasília): o RPC zera o contador
            // sozinho na primeira separação do mês (db/supabase_cota_mensal.sql).
            res.status(402).json({
                error: `Você já usou as ${limit} separações deste mês. O contador volta a zero no dia 1º.`,
                plan,
                limit,
            });
            return;
        }
    }

    try {
        const { prediction, model: model_name, version } = await startSeparation(audioUrl, requestedStems, allowedPrefix, replicateToken);

        // Registra ownership da prediction para o check-separation validar depois
        // (impede que outro usuário consulte esta separação por ID), junto com o
        // modelo, a versão, as faixas e o status pro custo de IA. O id da MVSEP entra na
        // mesma coluna, com o prefixo mvsep_.
        // Best-effort: falha aqui não deve derrubar a resposta, mas é logada.
        if (prediction?.id) {
            const owner = { replicate_id: prediction.id, user_id: auth.userId };
            let { error: ownErr } = await supabase
                .from('predictions')
                .insert({ ...owner, model: model_name, version, stem_count: requestedStems, status: 'starting' });
            if (isMissingColumn(ownErr)) {
                // Sem as colunas do custo, grava só o dono: a consulta da separação segue funcionando.
                console.warn('[separate-audio] colunas do custo de IA ausentes, grava so o dono:', ownErr?.code);
                ({ error: ownErr } = await supabase.from('predictions').insert(owner));
            }
            if (ownErr) {
                console.error('[separate-audio] ownership insert failed:', ownErr.message);
            }
        }

        res.status(200).json({ success: true, prediction, model_name });
    } catch (error: any) {
        console.error('[separate-audio] nenhum motor separou:', error?.message);
        if (!auth.isAdmin) {
            await supabase.rpc('refund_separation_token', { p_user_id: auth.userId });
        }
        res.status(502).json({ error: 'Separation service unavailable' });
    }
}
