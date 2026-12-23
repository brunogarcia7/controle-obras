// =====================================================
// CONFERENCIA.JS
// Lógica pura da tela "Conferência de Medição".
// Confere uma medição/nota (lida pela IA) contra os
// registros de locação do sistema, agrupando por contrato.
// Sem acesso a DOM nem a rede: fácil de testar.
// =====================================================

(() => {
    'use strict';

    // Tolerância padrão para somas proporcionais (centavos de arredondamento).
    const TOLERANCIA_PADRAO = 0.02;

    // Converte texto monetário BR/US em número. Retorna null quando ausente/ilegível.
    function moeda(valor) {
        if (valor === null || valor === undefined) return null;
        if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
        let texto = String(valor).trim();
        if (texto === '') return null;
        texto = texto.replace(/R\$|\s/g, '');
        if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.');
        else if (/^\d{1,3}(\.\d{3})+$/.test(texto)) texto = texto.replace(/\./g, '');
        if (!/^-?\d+(\.\d{1,2})?$/.test(texto)) return null;
        const numero = Number(texto);
        return Number.isFinite(numero) ? numero : null;
    }

    // Normaliza um número de contrato para comparação: mantém só os dígitos
    // e remove zeros à esquerda. "010716/A" -> "10716", "123656/2025" -> "1236562025"?
    // Não: sufixos como /A ou /2025 devem ser descartados. Por isso cortamos no
    // primeiro separador (barra, hífen, espaço) e só então pegamos os dígitos.
    function normalizarContrato(valor) {
        const texto = String(valor ?? '').trim();
        if (!texto) return '';
        // Pega o primeiro grupo "número" antes de qualquer separador /, -, espaço.
        const base = texto.split(/[\/\-\s]/)[0] || '';
        const digitos = base.replace(/\D/g, '');
        if (!digitos) return '';
        const semZeros = digitos.replace(/^0+/, '');
        return semZeros || '0';
    }

    // Detecta se a descrição de um item é, na verdade, um cabeçalho de contrato
    // do tipo "LOCAÇÃO CONFORME CONTRATO N°020512." e devolve o número normalizado.
    function extrairContratoDeCabecalho(descricao) {
        const texto = String(descricao ?? '');
        const match = texto.match(/contrato\s*n[º°o.]*\s*([0-9][0-9.\/-]*)/i);
        if (!match) return '';
        return normalizarContrato(match[1]);
    }

    // A partir da leitura da IA (com itens[] na ordem do documento), monta
    // a lista de contratos da medição com a soma de valores de cada um.
    // Regras:
    // - Linhas "CONTRATO N°XXXX" definem o contrato corrente (viram cabeçalho).
    // - Itens seguintes somam no contrato corrente.
    // - Se um item traz o próprio campo `contrato`, ele tem prioridade.
    // - Itens antes de qualquer contrato vão para o grupo "" (sem contrato).
    function agruparMedicaoPorContrato(leitura) {
        const itens = Array.isArray(leitura?.itens) ? leitura.itens : [];
        const contratoDoc = normalizarContrato(leitura?.contrato);
        const grupos = new Map();

        const obterGrupo = (chave) => {
            if (!grupos.has(chave)) {
                grupos.set(chave, {
                    contrato: chave,
                    total: 0,
                    itens: [],
                    temValorIlegivel: false
                });
            }
            return grupos.get(chave);
        };

        let contratoCorrente = contratoDoc || '';

        for (const item of itens) {
            const descricao = String(item?.equipamento ?? '').trim();
            const cabecalho = extrairContratoDeCabecalho(descricao);

            if (cabecalho) {
                contratoCorrente = cabecalho;
                // Garante que o grupo exista mesmo sem itens de valor.
                obterGrupo(contratoCorrente);
                continue;
            }

            const contratoItem = normalizarContrato(item?.contrato);
            const chave = contratoItem || contratoCorrente || contratoDoc || '';
            const grupo = obterGrupo(chave);

            const valor = moeda(item?.valor);
            if (valor === null) {
                // Valor vazio conta como 0; valor presente mas ilegível vira aviso.
                if (item?.valor !== '' && item?.valor !== null && item?.valor !== undefined) {
                    grupo.temValorIlegivel = true;
                }
            } else {
                grupo.total += valor;
            }
            grupo.itens.push({
                equipamento: descricao,
                valor: valor === null ? 0 : valor
            });
        }

        return [...grupos.values()];
    }

    // Soma o valor dos registros do sistema para um contrato (já filtrados por obra).
    function somarRegistrosDoContrato(registros) {
        return registros.reduce((soma, reg) => {
            const valor = moeda(reg?.valor);
            return soma + (valor === null ? 0 : valor);
        }, 0);
    }

    // Compara a medição (leitura da IA) com os registros do sistema de UMA obra.
    // `registrosDaObra`: array de locações (status ativo ou inativo) daquela obra.
    // Retorna um relatório com uma linha por contrato.
    function conferir(leitura, registrosDaObra, opcoes = {}) {
        const tolerancia = Number.isFinite(opcoes.tolerancia)
            ? opcoes.tolerancia
            : TOLERANCIA_PADRAO;

        const gruposMedicao = agruparMedicaoPorContrato(leitura)
            // Ignora grupo "sem contrato" quando não tem valor algum.
            .filter((g) => g.contrato !== '' || g.total > 0 || g.itens.length > 0);

        // Indexa registros do sistema por contrato normalizado.
        const registros = Array.isArray(registrosDaObra) ? registrosDaObra : [];
        const porContrato = new Map();
        for (const reg of registros) {
            const chave = normalizarContrato(reg?.contrato);
            if (!chave) continue;
            if (!porContrato.has(chave)) porContrato.set(chave, []);
            porContrato.get(chave).push(reg);
        }

        const linhas = [];
        const contratosConferidos = new Set();

        for (const grupo of gruposMedicao) {
            if (!grupo.contrato) {
                linhas.push({
                    contrato: '(sem número)',
                    status: 'sem_contrato',
                    valorMedicao: grupo.total,
                    valorSistema: null,
                    diferenca: null,
                    itensMedicao: grupo.itens.length,
                    mensagem: 'Itens sem contrato identificado na medição. Confira manualmente.'
                });
                continue;
            }

            contratosConferidos.add(grupo.contrato);
            const regs = porContrato.get(grupo.contrato) || [];

            if (regs.length === 0) {
                linhas.push({
                    contrato: grupo.contrato,
                    status: 'nao_encontrado',
                    valorMedicao: grupo.total,
                    valorSistema: null,
                    diferenca: null,
                    itensMedicao: grupo.itens.length,
                    mensagem: 'Contrato não encontrado nos registros desta obra.'
                });
                continue;
            }

            const valorSistema = somarRegistrosDoContrato(regs);
            const diferenca = Number((grupo.total - valorSistema).toFixed(2));
            const bate = Math.abs(diferenca) <= tolerancia;

            let status = bate ? 'ok' : 'divergente';
            let mensagem = bate
                ? 'Valores conferem com o contrato.'
                : `Valor da medição difere do contrato em ${formatarMoeda(Math.abs(diferenca))}. Confira manualmente.`;

            if (grupo.temValorIlegivel) {
                status = status === 'ok' ? 'ok_revisar' : 'divergente';
                mensagem += ' Há valores ilegíveis na medição; revise.';
            }

            linhas.push({
                contrato: grupo.contrato,
                status,
                valorMedicao: grupo.total,
                valorSistema,
                diferenca,
                itensMedicao: grupo.itens.length,
                itensSistema: regs.length,
                mensagem
            });
        }

        // Contratos do sistema (desta obra) que NÃO apareceram na medição.
        const ausentes = [];
        for (const [chave, regs] of porContrato.entries()) {
            if (contratosConferidos.has(chave)) continue;
            ausentes.push({
                contrato: chave,
                status: 'ausente_na_medicao',
                valorMedicao: null,
                valorSistema: somarRegistrosDoContrato(regs),
                diferenca: null,
                itensSistema: regs.length,
                mensagem: 'Contrato existe no sistema mas não apareceu na medição.'
            });
        }

        const resumo = {
            ok: linhas.filter((l) => l.status === 'ok' || l.status === 'ok_revisar').length,
            divergentes: linhas.filter((l) => l.status === 'divergente').length,
            naoEncontrados: linhas.filter((l) => l.status === 'nao_encontrado').length,
            semContrato: linhas.filter((l) => l.status === 'sem_contrato').length,
            ausentes: ausentes.length,
            totalMedicao: Number(linhas.reduce((s, l) => s + (l.valorMedicao || 0), 0).toFixed(2))
        };

        return {
            fornecedor: String(leitura?.fornecedor || '').trim(),
            linhas,
            ausentes,
            resumo,
            avisos: Array.isArray(leitura?.avisos) ? leitura.avisos : []
        };
    }

    function formatarMoeda(valor) {
        const numero = Number(valor) || 0;
        return numero.toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        });
    }

    const Conferencia = Object.freeze({
        moeda,
        normalizarContrato,
        extrairContratoDeCabecalho,
        agruparMedicaoPorContrato,
        somarRegistrosDoContrato,
        conferir,
        formatarMoeda,
        TOLERANCIA_PADRAO
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = Conferencia;
    }
    globalThis.Conferencia = Conferencia;
})();
