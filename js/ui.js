// =====================================================
// UI.JS
// Sistema Gestão de Equipamentos v7.0.0
// =====================================================

(() => {
    'use strict';

    const CHAVE_COLUNAS = 'controle_colunas';
    const CHAVE_TEMA = 'controle_tema';
    const CHAVE_ABA = 'controle_aba';
    const CHAVE_SIDEBAR = 'controle_sidebar';
    const CHAVE_METRICAS = 'controle_metricas_recolhidas';

    const obterElemento = (id) => document.getElementById(id);
    const viewportMobile = () => window.matchMedia('(max-width: 980px)').matches;

    const lerJSONLocal = (chave, valorPadrao = {}) => {
        try {
            const valor = JSON.parse(localStorage.getItem(chave) || 'null');
            return valor && typeof valor === 'object' ? valor : valorPadrao;
        } catch (erro) {
            console.warn(`[UI] Valor local inválido em ${chave}:`, erro);
            return valorPadrao;
        }
    };

    const textoSeguro = (valor, padrao = '--') => {
        const texto = String(valor ?? '').trim();
        return Utils.escapeStr(texto || padrao);
    };

    const atributoSeguro = (valor) => Utils.escapeStr(String(valor ?? ''));

    const normalizarStatus = (valor) =>
        String(valor || '').trim().toLowerCase();

    const normalizarFornecedor = (valor) =>
        Utils.normalizarFornecedor(valor);

    const urlAnexoSegura = (valor) => {
        if (!valor || typeof valor !== 'string') return '';

        try {
            const url = new URL(valor, window.location.href);
            return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
        } catch (_) {
            return '';
        }
    };

    const criarLinhaVazia = (mensagem) => `
        <tr>
            <td colspan="7" style="text-align:center;padding:28px;color:var(--text-light);">
                ${Utils.escapeStr(mensagem)}
            </td>
        </tr>
    `;

    const colunasSalvas = lerJSONLocal(CHAVE_COLUNAS, {});

    const UI = {
        colunasAtivas: {
            ...(CONFIG.COLUNAS_PADRAO || {}),
            ...colunasSalvas,
            acoes: true
        },

        atualizarStatusSistema(estado = 'loading', opcoes = {}) {
            const total = Number(opcoes?.total);
            const totalValido = Number.isFinite(total) && total >= 0;
            const detalheOnline = totalValido
                ? total === 0
                    ? 'Base conectada, sem registros'
                    : `${total.toLocaleString('pt-BR')} registro${total === 1 ? '' : 's'} carregado${total === 1 ? '' : 's'}`
                : 'Supabase conectado';

            const estados = {
                loading: {
                    cabecalho: 'Sincronizando dados',
                    titulo: 'Inicializando',
                    detalhe: 'Conectando à base'
                },
                online: {
                    cabecalho: 'Dados sincronizados',
                    titulo: 'Sistema disponível',
                    detalhe: detalheOnline
                },
                error: {
                    cabecalho: 'Conexão indisponível',
                    titulo: 'Atenção necessária',
                    detalhe: 'Verifique o acesso ao Supabase'
                }
            };

            const estadoSeguro = Object.prototype.hasOwnProperty.call(estados, estado)
                ? estado
                : 'loading';
            const config = estados[estadoSeguro];
            const cabecalho = obterElemento('system-health');
            const lateral = obterElemento('sidebar-status');
            const titulo = obterElemento('sidebar-status-title');
            const detalhe = obterElemento('sidebar-status-detail');

            if (cabecalho) {
                cabecalho.dataset.state = estadoSeguro;
                cabecalho.textContent = String(
                    opcoes?.cabecalho || config.cabecalho
                );
            }

            if (lateral) lateral.dataset.state = estadoSeguro;
            if (titulo) titulo.textContent = String(opcoes?.titulo || config.titulo);
            if (detalhe) detalhe.textContent = String(opcoes?.detalhe || config.detalhe);
        },

        inicializarTema() {
            const temaSalvo =
                localStorage.getItem(CHAVE_TEMA) ||
                localStorage.getItem('tema') ||
                'light';

            const escuro = temaSalvo === 'dark';
            document.documentElement.toggleAttribute('data-theme', escuro);

            if (!escuro) {
                document.documentElement.removeAttribute('data-theme');
            } else {
                document.documentElement.setAttribute('data-theme', 'dark');
            }

            const icone = obterElemento('tema-icone');
            const texto = obterElemento('tema-texto');

            if (icone) icone.textContent = escuro ? '☀️' : '🌙';
            if (texto) texto.textContent = escuro ? 'Modo Claro' : 'Modo Escuro';

            if (window.State) State.temaAtual = escuro ? 'dark' : 'light';

            UI.aplicarEstiloColunas();
        },

        toggleTema() {
            const escuroAtual =
                document.documentElement.getAttribute('data-theme') === 'dark';

            const novoTema = escuroAtual ? 'light' : 'dark';
            localStorage.setItem(CHAVE_TEMA, novoTema);
            localStorage.setItem('tema', novoTema);

            UI.inicializarTema();
        },

        inicializarSidebar() {
            const sidebar = obterElemento('sidebar');
            if (!sidebar) return;

            if (viewportMobile()) {
                sidebar.classList.remove('collapsed', 'mobile-open');
                document.body.classList.remove('nav-open');
                return;
            }

            const recolhida = localStorage.getItem(CHAVE_SIDEBAR) === 'collapsed';
            sidebar.classList.toggle('collapsed', recolhida);
            sidebar.classList.remove('mobile-open');
            document.body.classList.remove('nav-open');
        },

        toggleSidebar() {
            const sidebar = obterElemento('sidebar');
            if (!sidebar) return;

            if (viewportMobile()) {
                const aberta = sidebar.classList.toggle('mobile-open');
                document.body.classList.toggle('nav-open', aberta);
                return;
            }

            const recolhida = sidebar.classList.toggle('collapsed');
            localStorage.setItem(
                CHAVE_SIDEBAR,
                recolhida ? 'collapsed' : 'expanded'
            );
        },

        inicializarPainelMetricas() {
            let recolhido = false;

            try {
                recolhido = localStorage.getItem(CHAVE_METRICAS) === 'true';
            } catch (erro) {
                console.warn('[UI] Preferência dos indicadores indisponível:', erro);
            }

            UI.definirPainelMetricasRecolhido(recolhido, false);
        },

        definirPainelMetricasRecolhido(recolhido, salvar = true) {
            const secao = obterElemento('secao-metricas');
            const painel = obterElemento('painel-metricas');
            const botao = obterElemento('btn-toggle-metricas');
            if (!secao || !painel || !botao) return;

            if (recolhido && painel.contains(document.activeElement)) {
                botao.focus();
            }

            secao.classList.toggle('is-collapsed', recolhido);
            painel.inert = recolhido;
            painel.setAttribute('aria-hidden', String(recolhido));
            botao.setAttribute('aria-expanded', String(!recolhido));

            const rotulo = recolhido ? 'Mostrar indicadores' : 'Ocultar indicadores';
            botao.setAttribute('aria-label', rotulo);
            botao.title = rotulo;
            const texto = obterElemento('toggle-metricas-texto');
            if (texto) texto.textContent = rotulo;

            if (salvar) {
                try {
                    localStorage.setItem(CHAVE_METRICAS, String(recolhido));
                } catch (erro) {
                    console.warn('[UI] Não foi possível salvar a preferência dos indicadores:', erro);
                }
            }
        },

        togglePainelMetricas() {
            const botao = obterElemento('btn-toggle-metricas');
            if (!botao) return;
            UI.definirPainelMetricasRecolhido(
                botao.getAttribute('aria-expanded') === 'true'
            );
        },

        atualizarFiltroVencimento(tipo) {
            const vencidosAtivo = tipo === 'vencidos';

            // Card KPI "Contratos vencidos" e atalho "Vencidos" acompanham o filtro de vencidos.
            ['card-contratos-vencidos', 'atalho-vencidos'].forEach((id) => {
                const botao = obterElemento(id);
                if (!botao) return;
                botao.setAttribute('aria-pressed', String(vencidosAtivo));
                botao.title = vencidosAtivo
                    ? 'Remover filtro de contratos vencidos'
                    : 'Mostrar somente equipamentos com contratos vencidos';
            });

            // Estado visual dos atalhos por janela de dias.
            [
                ['atalho-vence-3', '3dias'],
                ['atalho-vence-7', '7dias']
            ].forEach(([id, tipoBotao]) => {
                const botao = obterElemento(id);
                if (!botao) return;
                botao.setAttribute('aria-pressed', String(tipo === tipoBotao));
            });

            const legenda = obterElemento('legenda-card-vencidos');
            if (legenda) legenda.textContent = vencidosAtivo ? 'Filtro ativo' : 'Ação necessária';
        },

        fecharSidebarMobile() {
            const sidebar = obterElemento('sidebar');
            sidebar?.classList.remove('mobile-open');
            document.body.classList.remove('nav-open');
        },

        inicializarAcessibilidade() {
            document
                .querySelectorAll('[role="button"][tabindex="0"]')
                .forEach((elemento) => {
                    if (elemento.dataset.keyboardReady === 'true') return;

                    elemento.addEventListener('keydown', (evento) => {
                        if (evento.key !== 'Enter' && evento.key !== ' ') return;
                        evento.preventDefault();
                        elemento.click();
                    });

                    elemento.dataset.keyboardReady = 'true';
                });

            if (!UI._resizeSidebarRegistrado) {
                window.addEventListener('resize', () => UI.inicializarSidebar());
                UI._resizeSidebarRegistrado = true;
            }

            if (!UI._atalhosGlobaisRegistrados) {
                document.addEventListener('keydown', (evento) => {
                    if (evento.key !== 'Escape') return;

                    if (document.body.classList.contains('nav-open')) {
                        UI.fecharSidebarMobile();
                        return;
                    }

                    const modais = [...document.querySelectorAll('.modal-overlay')]
                        .filter((modal) => {
                            if (modal.id === 'global-loader') return false;
                            return window.getComputedStyle(modal).display !== 'none';
                        });

                    const modalVisivel = modais.at(-1);
                    if (!modalVisivel) return;

                    if (modalVisivel.id === 'modal-confirm' && window.Utils) {
                        Utils.fecharConfirm();
                        return;
                    }

                    UI.fecharModal(modalVisivel.id);
                });

                UI._atalhosGlobaisRegistrados = true;
            }
        },

        abrirModal(id) {
            const modal = obterElemento(id);
            if (!modal) {
                console.warn(`[UI] Modal não encontrado: ${id}`);
                return;
            }

            if (id === 'modal-colunas') {
                ['obra', 'equip', 'periodo', 'contrato', 'valor', 'anexo']
                    .forEach((chave) => {
                        const checkbox = obterElemento(`chk-col-${chave}`);
                        if (checkbox) {
                            checkbox.checked = UI.colunasAtivas[chave] !== false;
                        }
                    });
            }

            modal.style.display = 'flex';
            modal.setAttribute('aria-hidden', 'false');
        },

        fecharModal(id) {
            const modal = obterElemento(id);
            if (!modal) return;

            modal.style.display = 'none';
            modal.setAttribute('aria-hidden', 'true');
        },

        mudarAba(aba) {
            const abaSegura = String(aba || 'locacoes');
            const menu = obterElemento(`menu-${abaSegura}`);
            const secao = obterElemento(`secao-${abaSegura}`);

            if (!menu || !secao) {
                console.warn(`[UI] Aba não encontrada: ${abaSegura}`);
                if (abaSegura !== 'locacoes') UI.mudarAba('locacoes');
                return;
            }

            document
                .querySelectorAll('.sidebar .menu-item[id^="menu-"]')
                .forEach((elemento) => elemento.classList.remove('active'));

            document
                .querySelectorAll('.secao-tabela')
                .forEach((elemento) => elemento.classList.remove('animate-show'));

            menu.classList.add('active');
            secao.classList.add('animate-show');

            localStorage.setItem(CHAVE_ABA, abaSegura);
            if (window.State) State.abaAtual = abaSegura;

            UI.fecharSidebarMobile();

            if (abaSegura === 'sistema') UI.renderizarLogs();
            if (abaSegura === 'alertas' && window.AlertasManager) {
                window.AlertasManager.renderizarTela();
            }
            if (abaSegura === 'conferencia' && window.ConferenciaUI) {
                window.ConferenciaUI.popularObras();
            }
        },

        aplicarEstiloColunas() {
            const regras = [];

            ['obra', 'equip', 'periodo', 'contrato', 'valor', 'anexo']
                .forEach((chave) => {
                    if (UI.colunasAtivas[chave] === false) {
                        regras.push(`.col-${chave} { display: none !important; }`);
                    }
                });

            const estilo = obterElemento('dynamic-columns-style');
            if (estilo) estilo.textContent = regras.join('\n');
        },

        salvarColunas() {
            ['obra', 'equip', 'periodo', 'contrato', 'valor', 'anexo']
                .forEach((chave) => {
                    const checkbox = obterElemento(`chk-col-${chave}`);
                    if (checkbox) UI.colunasAtivas[chave] = checkbox.checked;
                });

            UI.colunasAtivas.acoes = true;
            localStorage.setItem(
                CHAVE_COLUNAS,
                JSON.stringify(UI.colunasAtivas)
            );

            UI.aplicarEstiloColunas();
            UI.fecharModal('modal-colunas');
            Utils.showToast('Visualização atualizada!', 'success');
        },

        renderizarLogs() {
            const tbody = obterElemento('body-logs');
            if (!tbody) return;

            let logs = [];
            try {
                const valor = JSON.parse(
                    localStorage.getItem('controle_logs') || '[]'
                );
                logs = Array.isArray(valor) ? valor : [];
            } catch (erro) {
                console.warn('[UI] Log local inválido:', erro);
            }

            if (logs.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="3" style="text-align:center;padding:20px;">
                            Nenhum log registrado.
                        </td>
                    </tr>
                `;
                return;
            }

            tbody.innerHTML = logs.map((log) => {
                const acao = String(log?.acao || 'Ação');
                const cor = /exclu|arquiv/i.test(acao)
                    ? 'var(--danger)'
                    : /edit|renova/i.test(acao)
                        ? 'var(--warning)'
                        : 'var(--success)';

                return `
                    <tr>
                        <td style="font-size:.8rem;color:var(--text-light);">
                            ${textoSeguro(log?.data, '-')}
                        </td>
                        <td>
                            <span style="color:${cor};font-weight:bold;font-size:.8rem;">
                                ${textoSeguro(acao, 'Ação')}
                            </span>
                        </td>
                        <td style="font-size:.85rem;font-weight:600;">
                            ${textoSeguro(log?.detalhe, '-')}
                        </td>
                    </tr>
                `;
            }).join('');
        },

        atualizarKPIsEDashboards() {
            const registros = Array.isArray(State.dadosFiltrados)
                ? State.dadosFiltrados
                : [];

            let total = 0;
            let ativos = 0;
            let arquivados = 0;
            const fornecedores = new Set();
            const contratos = new Set();

            registros.forEach((item) => {
                const quantidade = Math.max(1, Number.parseInt(item.quantidade, 10) || 1);
                const status = normalizarStatus(item.status);

                total += quantidade;

                if (status === 'ativo') {
                    ativos += quantidade;

                    const contrato = String(item.contrato || '').trim();
                    if (
                        contrato &&
                        ![
                            'NF via IA App',
                            'NF Compra',
                            'Sem Contrato',
                            'Cadastro Manual'
                        ].includes(contrato)
                    ) {
                        contratos.add(contrato);
                    }
                } else if (status === 'inativo') {
                    arquivados += quantidade;
                }

                const fornecedor = normalizarFornecedor(
                    item.fornecedor
                );

                if (
                    status !== 'excluido' &&
                    fornecedor !== 'Não identificado'
                ) {
                    fornecedores.add(fornecedor);
                }
            });

            const valores = {
                'kpi-total': total,
                'kpi-ativos': ativos,
                'kpi-arquivados': arquivados,
                'kpi-contratos': contratos.size,
                'kpi-fornecedores': fornecedores.size
            };

            Object.entries(valores).forEach(([id, valor]) => {
                const elemento = obterElemento(id);
                if (elemento) elemento.textContent = String(valor);
            });
        },

        renderizarTabelas() {
            try {
                const listas = {
                    locacoes: [],
                    compras: [],
                    historico: [],
                    excluidos: []
                };

                const hoje = new Date();
                hoje.setHours(0, 0, 0, 0);

                const registros = Array.isArray(State.dadosFiltrados)
                    ? State.dadosFiltrados
                    : [];

                registros.forEach((item) => {
                    const status = normalizarStatus(item.status);
                    const proprio = Utils.ehPatrimonioProprio(item);
                    const quantidade = Math.max(
                        1,
                        Number.parseInt(item.quantidade, 10) || 1
                    );

                    const urlAnexo = urlAnexoSegura(item.anexo);
                    let botaoAnexo = '<span class="btn-sem-anexo">Sem anexo</span>';

                    if (urlAnexo) {
                        const pdf = /\.pdf(?:$|[?#])/i.test(urlAnexo) ||
                            String(item.anexo).toLowerCase().includes('pdf');

                        botaoAnexo = `
                            <a href="${atributoSeguro(urlAnexo)}"
                               target="_blank"
                               rel="noopener noreferrer"
                               class="btn-anexo${pdf ? ' pdf-style' : ''}">
                                ${pdf ? '📄 Ver PDF' : '📸 Ver Foto'}
                            </a>
                        `;
                    }

                    let alertas = '';
                    if (!item.fornecedor || item.fornecedor === 'Não identificado') {
                        alertas += '<span class="smart-alert alert-yellow">⚠️ Sem Fornecedor</span>';
                    }

                    if (Utils.contratoEstaVencido(item)) {
                        alertas += '<span class="smart-alert alert-red">🚨 Vencido</span>';
                    }

                    const contratoOriginal = String(item.contrato || '').trim();
                    const contratoVisivel =
                        contratoOriginal &&
                        ![
                            'NF via IA App',
                            'NF Compra',
                            'Sem Contrato',
                            'Cadastro Manual'
                        ].includes(contratoOriginal)
                            ? `<span class="highlight-txt">${textoSeguro(contratoOriginal, '--')}</span>`
                            : '--';

                    const indenizacao = Number(item.valor_indenizacao) || 0;
                    const indenizacaoHtml = indenizacao > 0
                        ? `<br><div class="indeniz-tag">Indenização: ${Utils.formatarMoeda(indenizacao)}</div>`
                        : '';

                    const id = atributoSeguro(item.id);
                    const nome = atributoSeguro(item.equipamento || 'Equipamento');
                    const fim = atributoSeguro(item.data_fim || '');
                    const unidade = atributoSeguro(item.unidade || 'Dia');

                    let botoes = '';

                    if (status === 'ativo') {
                        botoes += `<button class="btn-action-small" data-action="editar" data-id="${id}" title="Editar">✏️</button>`;

                        if (!proprio) {
                            botoes += `<button class="btn-action-small" data-action="renovar" data-id="${id}" data-fim="${fim}" data-uni="${unidade}" title="Renovar">🔄</button>`;
                        }

                        botoes += `<button class="btn-action-small" data-action="devolver" data-id="${id}" data-nome="${nome}" title="Devolver (Histórico)">↩️</button>`;
                        botoes += `<button class="btn-action-small" data-action="excluir" data-id="${id}" data-nome="${nome}" title="Mover para Itens Excluídos">🗑️</button>`;
                    } else if (status === 'inativo') {
                        botoes = `
                            <span class="status-badge" style="margin-right:8px;">Devolvido</span>
                            <button class="btn-action-small" data-action="restaurar" data-id="${id}" data-nome="${nome}" title="Restaurar para Ativos">🔄</button>
                        `;
                    } else if (status === 'excluido') {
                        botoes = `
                            <span class="status-badge" style="margin-right:8px;background:var(--danger);color:#fff;">Excluído</span>
                            <button class="btn-action-small" data-action="restaurar" data-id="${id}" data-nome="${nome}" title="Restaurar para Ativos">🔄</button>
                        `;
                    } else {
                        botoes = `
                            <span class="status-badge" style="margin-right:8px;background:var(--warning);color:#fff;">Status indefinido</span>
                            <button class="btn-action-small" data-action="restaurar" data-id="${id}" data-nome="${nome}" title="Forçar restauração">🔄</button>
                        `;
                    }

                    const periodoPrincipal = proprio
                        ? Utils.formatarData(item.data_inicio)
                        : textoSeguro(item.unidade, 'Mês');

                    const periodoSecundario = !proprio
                        ? `<span class="sub-txt" style="color:var(--primary);font-weight:600;">Vence: ${Utils.formatarData(item.data_fim)}</span>`
                        : '';

                    const colunaDevolucao = status === 'inativo'
                        ? `<td class="col-periodo"><div class="group-info"><span class="main-txt">${
                            item.data_devolucao
                                ? Utils.formatarData(item.data_devolucao)
                                : '--'
                        }</span></div></td>`
                        : '';

                    const linha = `
                        <tr>
                            <td class="col-obra">
                                <div class="group-info">
                                    <span class="main-txt">${textoSeguro(item.obra, '--')}</span>
                                    <span class="sub-txt">Forn: ${textoSeguro(item.fornecedor, '--')}</span>
                                </div>
                            </td>
                            <td class="col-equip">
                                <span class="main-txt">
                                    <span class="qtd-badge">${quantidade} UN</span>
                                    ${textoSeguro(item.equipamento, '--')}
                                </span>
                                <div style="margin-top:4px;">${alertas}</div>
                            </td>
                            <td class="col-periodo">
                                <div class="group-info">
                                    <span class="main-txt">${periodoPrincipal}</span>
                                    ${periodoSecundario}
                                </div>
                            </td>
                            ${colunaDevolucao}
                            <td class="col-contrato">
                                <div class="group-info"><span class="main-txt">${contratoVisivel}</span></div>
                            </td>
                            <td class="col-valor">
                                <div class="group-info">
                                    <span class="price-tag">${Utils.formatarMoeda(item.valor)}</span>
                                    ${indenizacaoHtml}
                                </div>
                            </td>
                            <td class="col-anexo">${botaoAnexo}</td>
                            <td class="col-acoes"><div class="action-buttons">${botoes}</div></td>
                        </tr>
                    `;

                    if (status === 'excluido') {
                        listas.excluidos.push(linha);
                    } else if (status === 'inativo') {
                        listas.historico.push(linha);
                    } else if (proprio && status === 'ativo') {
                        listas.compras.push(linha);
                    } else {
                        listas.locacoes.push(linha);
                    }
                });

                const configuracoes = [
                    ['body-locacoes', 'tabela-locacoes', listas.locacoes, 'Nenhuma locação ativa encontrada.'],
                    ['body-compras', 'tabela-compras', listas.compras, 'Nenhum patrimônio próprio encontrado.'],
                    ['body-historico', 'tabela-historico', listas.historico, 'Nenhum equipamento devolvido encontrado.'],
                    ['body-excluidos', 'tabela-excluidos', listas.excluidos, 'Nenhum item excluído encontrado.']
                ];

                configuracoes.forEach(([bodyId, tabelaId, linhas, vazio]) => {
                    const corpo = obterElemento(bodyId);
                    const tabela = obterElemento(tabelaId);

                    if (corpo) corpo.innerHTML = linhas.length
                        ? linhas.join('')
                        : criarLinhaVazia(vazio);

                    if (tabela) tabela.style.display = 'table';
                });

                document
                    .querySelectorAll('.loader')
                    .forEach((elemento) => {
                        elemento.style.display = 'none';
                    });

            } catch (erro) {
                console.error('[UI] Erro ao renderizar tabelas:', erro);
                Utils.showToast(
                    'Os dados chegaram, mas não foi possível montar as tabelas.',
                    'error'
                );
            }
        },

        renderizarModuloFornecedores() {
            const tbody = obterElemento('body-fornecedores');
            const tabela = obterElemento('tabela-fornecedores');
            if (!tbody) return;

            const contagem = new Map();
            const registros = Array.isArray(State.dadosFiltrados)
                ? State.dadosFiltrados
                : [];

            registros.forEach((item) => {
                if (normalizarStatus(item.status) !== 'ativo') return;

                const fornecedor = normalizarFornecedor(
                    item.fornecedor
                );

                const quantidade = Math.max(
                    1,
                    Number.parseInt(item.quantidade, 10) || 1
                );

                contagem.set(
                    fornecedor,
                    (contagem.get(fornecedor) || 0) + quantidade
                );
            });

            const fornecedores = [...contagem.keys()]
                .sort((a, b) => a.localeCompare(b, 'pt-BR'));

            if (fornecedores.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="3" style="text-align:center;padding:28px;color:var(--text-light);">
                            Nenhum fornecedor ativo encontrado.
                        </td>
                    </tr>
                `;
                if (tabela) tabela.style.display = 'table';
                return;
            }

            tbody.innerHTML = fornecedores.map((fornecedor) => {
                const fornecedorAtributo = atributoSeguro(fornecedor);

                return `
                    <tr>
                        <td class="col-obra"><span class="main-txt">${textoSeguro(fornecedor)}</span></td>
                        <td class="col-equip"><span class="status-badge highlight">${contagem.get(fornecedor)} ativos</span></td>
                        <td class="col-acoes">
                            <div class="action-buttons">
                                <button class="btn-action-small" data-action="renomear-forn" data-nome="${fornecedorAtributo}" title="Renomear">✏️</button>
                                <button class="btn-action-small" data-action="mesclar-forn" data-nome="${fornecedorAtributo}" title="Mesclar">🔗</button>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');

            if (tabela) tabela.style.display = 'table';
        }
    };

    window.UI = UI;
})();
