// =====================================================
// CONFERENCIA-UI.JS
// Tela "Conferência de Medição".
// Anexa a medição/NF, chama a IA (Edge Function gemini-ocr)
// e confronta com os contratos do sistema via Conferencia.conferir.
// =====================================================

(() => {
    'use strict';

    const TIMEOUT_IA_MS = 75000;
    const LIMITE_PROCESSADO_BYTES = 8 * 1024 * 1024;

    let arquivoSelecionado = null;
    let controllerAtivo = null;

    function cfg(chave, padrao) {
        return (window.CONFIG && window.CONFIG[chave]) || padrao;
    }

    function endpointOCR() {
        const url = cfg('SUPABASE_URL', '');
        const fn = cfg('OCR_FUNCTION_NAME', 'gemini-ocr');
        return `${url}/functions/v1/${fn}`;
    }

    function el(id) {
        return document.getElementById(id);
    }

    function setStatus(texto, tipo = 'info') {
        const alvo = el('conf-status');
        if (!alvo) return;
        alvo.textContent = texto || '';
        alvo.dataset.tipo = tipo;
        alvo.style.display = texto ? 'block' : 'none';
    }

    // Popula o seletor de obras a partir dos registros carregados.
    function popularObras() {
        const select = el('conf-obra');
        if (!select) return;
        const registros = Array.isArray(State?.dadosGlobais) ? State.dadosGlobais : [];
        const obras = [...new Set(
            registros.map((r) => r && r.obra).filter(Boolean)
        )].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));

        const atual = select.value;
        select.innerHTML = '<option value="">Selecione a obra...</option>';
        obras.forEach((obra) => select.add(new Option(obra, obra)));
        if (atual && obras.includes(atual)) select.value = atual;
    }

    function selecionarArquivo(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        try {
            StorageService.validarArquivo(file);
            arquivoSelecionado = file;
            const nome = el('conf-arquivo-nome');
            if (nome) {
                nome.textContent = `${file.name} (${StorageService.formatarBytes(file.size)})`;
                nome.style.color = 'var(--primary)';
            }
            setStatus('');
        } catch (erro) {
            arquivoSelecionado = null;
            Utils.showToast(erro.message || 'Arquivo inválido.', 'warning');
        }
    }

    function lerBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const url = String(reader.result || '');
                const sep = url.indexOf(',');
                if (sep < 0) return reject(new Error('Falha ao converter o arquivo.'));
                resolve(url.slice(sep + 1).replace(/\s/g, ''));
            };
            reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
            reader.readAsDataURL(blob);
        });
    }

    async function chamarIA(preparado, requestId) {
        const controller = new AbortController();
        controllerAtivo = controller;
        const timer = setTimeout(() => controller.abort(), TIMEOUT_IA_MS);
        const base64 = await lerBase64(preparado.blob);

        const payload = {
            requestId,
            file: {
                name: preparado.arquivo?.name || preparado.blob?.name || arquivoSelecionado?.name || 'medicao',
                mimeType: preparado.mimeType,
                size: preparado.blob.size,
                data: base64
            }
        };

        try {
            const resposta = await fetch(endpointOCR(), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'apikey': cfg('SUPABASE_KEY', ''),
                    'x-request-id': requestId
                },
                body: JSON.stringify(payload),
                signal: controller.signal,
                cache: 'no-store'
            });

            const texto = await resposta.text();
            let data = {};
            if (texto) {
                try {
                    data = JSON.parse(texto);
                } catch {
                    throw new Error(`A IA retornou conteúdo inválido (HTTP ${resposta.status}).`);
                }
            }
            if (!resposta.ok || data?.error) {
                throw new Error(data?.error || `Falha na análise (HTTP ${resposta.status}).`);
            }
            return data;
        } catch (erro) {
            if (erro.name === 'AbortError') {
                throw new Error('A análise excedeu o tempo limite. Tente novamente.');
            }
            throw erro;
        } finally {
            clearTimeout(timer);
            if (controllerAtivo === controller) controllerAtivo = null;
        }
    }

    async function conferir() {
        const obra = el('conf-obra')?.value || '';
        if (!obra) {
            Utils.showToast('Selecione a obra.', 'warning');
            return;
        }
        if (!arquivoSelecionado) {
            Utils.showToast('Anexe a medição ou nota fiscal.', 'warning');
            return;
        }

        limparResultado();
        const requestId = (window.crypto?.randomUUID?.() || `conf-${Date.now()}`);
        Utils.showLoader('Analisando documento com a IA...');

        try {
            const preparado = await StorageService.prepararArquivo(arquivoSelecionado);
            if (preparado.blob.size > LIMITE_PROCESSADO_BYTES) {
                throw new Error('O arquivo processado ficou maior que 8 MB. Reduza a resolução.');
            }

            const leitura = await chamarIA(preparado, requestId);

            // Registros da obra escolhida: ativos e devolvidos (inativos).
            const registrosDaObra = (Array.isArray(State?.dadosGlobais) ? State.dadosGlobais : [])
                .filter((r) => r && r.obra === obra &&
                    ['ativo', 'inativo'].includes(String(r.status || '').toLowerCase()));

            const relatorio = Conferencia.conferir(leitura, registrosDaObra);
            renderizarResultado(relatorio, obra);
            setStatus('Conferência concluída. Revise os contratos marcados em amarelo e vermelho.', 'success');
        } catch (erro) {
            console.error('[Conferencia] Falha:', erro);
            setStatus(erro.message || 'Falha ao conferir a medição.', 'error');
            Utils.showToast(erro.message || 'Falha ao conferir a medição.', 'error');
        } finally {
            Utils.hideLoader();
        }
    }

    function limparResultado() {
        const corpo = el('conf-resultado');
        if (corpo) corpo.innerHTML = '';
        const resumo = el('conf-resumo');
        if (resumo) resumo.innerHTML = '';
    }

    const CORES = {
        ok: { cor: 'var(--success)', rotulo: 'OK', icone: '🟢' },
        ok_revisar: { cor: 'var(--warning)', rotulo: 'OK (revisar)', icone: '🟡' },
        divergente: { cor: 'var(--warning)', rotulo: 'Divergente', icone: '🟡' },
        nao_encontrado: { cor: 'var(--danger)', rotulo: 'Não encontrado', icone: '🔴' },
        sem_contrato: { cor: 'var(--danger)', rotulo: 'Sem contrato', icone: '🔴' }
    };

    function moeda(v) {
        if (v === null || v === undefined) return '--';
        return Conferencia.formatarMoeda(v);
    }

    function esc(valor) {
        return String(valor ?? '')
            .replaceAll('&', '&amp;').replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    }

    function qtd(v) {
        return (v === null || v === undefined) ? '--' : String(v);
    }

    function linhaHtml(l) {
        const c = CORES[l.status] || CORES.sem_contrato;
        // Destaca a quantidade quando medição e sistema divergem (ambos conhecidos).
        const qtdDiverge = l.qtdSistema !== null && l.qtdSistema !== undefined &&
            l.qtdMedicao !== null && l.qtdMedicao !== undefined &&
            Number(l.qtdMedicao) !== Number(l.qtdSistema);
        const corQtd = qtdDiverge ? 'color:var(--warning);font-weight:700;' : '';
        return `
            <tr>
                <td><strong>${esc(l.contrato)}</strong></td>
                <td><span style="color:${c.cor};font-weight:700;">${c.icone} ${c.rotulo}</span></td>
                <td style="font-size:0.8rem;">${esc(l.equipamentos || '—')}</td>
                <td style="text-align:center;${corQtd}">${qtd(l.qtdMedicao)}</td>
                <td style="text-align:center;${corQtd}">${qtd(l.qtdSistema)}</td>
                <td style="text-align:right;">${moeda(l.valorMedicao)}</td>
                <td style="text-align:right;">${moeda(l.valorSistema)}</td>
                <td style="text-align:right;">${l.diferenca === null ? '--' : moeda(l.diferenca)}</td>
                <td style="font-size:0.8rem;color:var(--text-light);">${esc(l.mensagem)}</td>
            </tr>
        `;
    }

    function renderizarResultado(relatorio, obra) {
        const resumoEl = el('conf-resumo');
        if (resumoEl) {
            const r = relatorio.resumo;
            resumoEl.innerHTML = `
                <div class="conf-resumo-box">
                    <div><strong>Obra:</strong> ${esc(obra)}</div>
                    <div><strong>Fornecedor (IA):</strong> ${esc(relatorio.fornecedor || '—')}</div>
                    <div><strong>Total da medição:</strong> ${moeda(r.totalMedicao)}</div>
                    <div class="conf-tags">
                        <span class="conf-tag ok">🟢 ${r.ok} OK</span>
                        <span class="conf-tag warn">🟡 ${r.divergentes} divergente(s)</span>
                        <span class="conf-tag danger">🔴 ${r.naoEncontrados + r.semContrato} sem contrato</span>
                    </div>
                </div>
            `;
        }

        const corpo = el('conf-resultado');
        if (!corpo) return;

        const todas = relatorio.linhas;
        if (todas.length === 0) {
            corpo.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--text-light);">A IA não identificou contratos neste documento.</td></tr>`;
            return;
        }
        corpo.innerHTML = todas.map(linhaHtml).join('');

        // Avisos da IA (ex.: leitura parcial) abaixo da tabela.
        const avisosEl = el('conf-avisos');
        if (avisosEl) {
            if (Array.isArray(relatorio.avisos) && relatorio.avisos.length) {
                avisosEl.style.display = 'block';
                avisosEl.innerHTML = '<strong>Avisos da IA:</strong><ul>' +
                    relatorio.avisos.map((a) => `<li>${esc(a)}</li>`).join('') + '</ul>';
            } else {
                avisosEl.style.display = 'none';
                avisosEl.innerHTML = '';
            }
        }
    }

    const ConferenciaUI = Object.freeze({
        popularObras,
        selecionarArquivo,
        conferir,
        limparResultado
    });

    globalThis.ConferenciaUI = ConferenciaUI;
})();
