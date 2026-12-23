import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Carrega o módulo real (IIFE) num contexto isolado.
const codigo = readFileSync(new URL('../js/conferencia.js', import.meta.url), 'utf8');
const contexto = { module: { exports: {} }, console };
contexto.globalThis = contexto;
vm.createContext(contexto);
vm.runInContext(codigo, contexto, { filename: 'conferencia.js' });
const C = contexto.Conferencia;

test('normalizarContrato mantém só dígitos e remove zeros à esquerda e sufixos', () => {
    assert.equal(C.normalizarContrato('010716/A'), '10716');
    assert.equal(C.normalizarContrato('123656/2025'), '123656');
    assert.equal(C.normalizarContrato('46637'), '46637');
    assert.equal(C.normalizarContrato(' 021079'), '21079');
    assert.equal(C.normalizarContrato('N°020512'), '20512');
    assert.equal(C.normalizarContrato('-'), '');
    assert.equal(C.normalizarContrato(''), '');
    assert.equal(C.normalizarContrato(null), '');
});

test('020512 da nota casa com 10716-style do sistema por dígitos', () => {
    // Mesmos dígitos em formatos diferentes devem bater.
    assert.equal(C.normalizarContrato('020512'), C.normalizarContrato('20512/A'));
    assert.equal(C.normalizarContrato('20512'), C.normalizarContrato('020512/2025'));
});

test('extrairContratoDeCabecalho reconhece as linhas de contrato da nota', () => {
    assert.equal(C.extrairContratoDeCabecalho('LOCAÇÃO CONFORME CONTRATO N°020512.'), '20512');
    assert.equal(C.extrairContratoDeCabecalho('LOCAÇÃO CONFORME CONTRATO N°023466.'), '23466');
    assert.equal(C.extrairContratoDeCabecalho('VIBRADOR ALTA FREQUENCIA PORTATIL (004-0089)'), '');
    assert.equal(C.extrairContratoDeCabecalho('GERADOR 10 KVA (031-0017)'), '');
});

test('moeda converte formatos BR e trata vazio/ilegível', () => {
    assert.equal(C.moeda('1.400,00'), 1400);
    assert.equal(C.moeda('168,67'), 168.67);
    assert.equal(C.moeda('0,00'), 0);
    assert.equal(C.moeda('10.445,00'), 10445);
    assert.equal(C.moeda(''), null);
    assert.equal(C.moeda(null), null);
    assert.equal(C.moeda('abc'), null);
    assert.equal(C.moeda(220), 220);
});

// Trecho fiel do PDF de exemplo: um cabeçalho de contrato seguido dos itens.
const leituraExemplo = {
    fornecedor: 'TETO LOCADORA DE MAQUINAS E EQUIPAMENTOS LTDA',
    contrato: '',
    avisos: [],
    itens: [
        { equipamento: 'LOCAÇÃO CONFORME CONTRATO N°020512.', valor: '0,00' },
        { equipamento: 'ALÇA PARA MOTOR VIBRADOR PORTÁTIL', valor: '0,00' },
        { equipamento: 'VIBRADOR ALTA FREQUENCIA PORTATIL (004-0089)', valor: '220,00' },
        { equipamento: 'VIBRADOR ALTA FREQUENCIA PORTATIL (004-0113)', valor: '168,67' },
        { equipamento: 'VIBRADOR ALTA FREQUENCIA PORTATIL (004-0141)', valor: '51,33' },
        { equipamento: 'LOCAÇÃO CONFORME CONTRATO N°023466.', valor: '0,00' },
        { equipamento: 'GERADOR 10 KVA (031-0017)', valor: '1.400,00' }
    ]
};

test('agruparMedicaoPorContrato soma os itens sob cada cabeçalho de contrato', () => {
    const grupos = C.agruparMedicaoPorContrato(leituraExemplo);
    const g20512 = grupos.find((g) => g.contrato === '20512');
    const g23466 = grupos.find((g) => g.contrato === '23466');
    assert.ok(g20512, 'contrato 20512 deve existir');
    assert.equal(Number(g20512.total.toFixed(2)), 440); // 220 + 168.67 + 51.33
    assert.equal(Number(g23466.total.toFixed(2)), 1400);
});

test('conferir marca OK quando a soma proporcional bate com o contrato do sistema', () => {
    const registros = [
        { contrato: '020512/A', valor: 440, obra: 'Sede Start Química', status: 'ativo' },
        { contrato: '23466', valor: 1400, obra: 'Sede Start Química', status: 'ativo' }
    ];
    const rel = C.conferir(leituraExemplo, registros);
    const l20512 = rel.linhas.find((l) => l.contrato === '20512');
    const l23466 = rel.linhas.find((l) => l.contrato === '23466');
    assert.equal(l20512.status, 'ok');
    assert.equal(l23466.status, 'ok');
    assert.equal(rel.resumo.ok, 2);
    assert.equal(rel.resumo.divergentes, 0);
});

test('conferir aceita diferença dentro da tolerância de centavos', () => {
    const registros = [{ contrato: '20512', valor: 440.01, obra: 'X', status: 'ativo' }];
    const leitura = { itens: [
        { equipamento: 'CONTRATO N°020512', valor: '0,00' },
        { equipamento: 'ITEM', valor: '440,00' }
    ] };
    const rel = C.conferir(leitura, registros);
    assert.equal(rel.linhas[0].status, 'ok');
});

test('conferir marca divergente quando o valor não bate', () => {
    const registros = [{ contrato: '20512', valor: 500, obra: 'X', status: 'ativo' }];
    const leitura = { itens: [
        { equipamento: 'CONTRATO N°020512', valor: '0,00' },
        { equipamento: 'ITEM', valor: '440,00' }
    ] };
    const rel = C.conferir(leitura, registros);
    assert.equal(rel.linhas[0].status, 'divergente');
    assert.equal(rel.resumo.divergentes, 1);
    assert.match(rel.linhas[0].mensagem, /difere/i);
});

test('conferir marca contrato não encontrado quando não há registro na obra', () => {
    const rel = C.conferir(leituraExemplo, []);
    assert.ok(rel.linhas.every((l) => l.status === 'nao_encontrado'));
    assert.equal(rel.resumo.naoEncontrados, 2);
});

test('contratos do sistema que não vieram na medição são ignorados', () => {
    const registros = [
        { contrato: '020512', valor: 440, obra: 'X', status: 'ativo' },
        { contrato: '99999', valor: 300, obra: 'X', status: 'inativo' }
    ];
    const rel = C.conferir(leituraExemplo, registros);
    // Só os contratos da medição aparecem: 20512 (ok) e 23466 (não encontrado).
    assert.equal(rel.ausentes, undefined);
    assert.equal(rel.linhas.length, 2);
    assert.ok(rel.linhas.some((l) => l.contrato === '20512' && l.status === 'ok'));
    assert.ok(rel.linhas.some((l) => l.contrato === '23466' && l.status === 'nao_encontrado'));
    // 99999 não deve aparecer em lugar nenhum.
    assert.ok(!rel.linhas.some((l) => l.contrato === '99999'));
});

test('relatório traz quantidade da medição, do sistema e lista de equipamentos', () => {
    const leitura = { itens: [
        { equipamento: 'CONTRATO N°020512', valor: '0,00' },
        { equipamento: 'VIBRADOR A', quantidade: 2, valor: '220,00' },
        { equipamento: 'VIBRADOR B', quantidade: 1, valor: '220,00' }
    ] };
    const registros = [
        { contrato: '20512', quantidade: 2, valor: 220, obra: 'X', status: 'ativo' },
        { contrato: '020512/A', quantidade: 3, valor: 220, obra: 'X', status: 'ativo' }
    ];
    const rel = C.conferir(leitura, registros);
    const l = rel.linhas.find((x) => x.contrato === '20512');
    assert.equal(l.qtdMedicao, 3);           // 2 + 1
    assert.equal(l.qtdSistema, 5);           // 2 + 3
    assert.match(l.equipamentos, /VIBRADOR A/);
    assert.match(l.equipamentos, /VIBRADOR B/);
});

test('quantidade usa 1 quando ausente e soma registros do sistema', () => {
    assert.equal(C.somarQuantidadesDoContrato([{ quantidade: 2 }, { quantidade: null }, {}]), 4);
    assert.equal(C.resumirEquipamentos([{ equipamento: 'A' }, { equipamento: 'A' }, { equipamento: 'B' }]), 'A; B');
});

test('vários registros do mesmo contrato somam no sistema', () => {
    const registros = [
        { contrato: '20512', valor: 220, obra: 'X', status: 'ativo' },
        { contrato: '020512/A', valor: 168.67, obra: 'X', status: 'ativo' },
        { contrato: '20512', valor: 51.33, obra: 'X', status: 'inativo' }
    ];
    const rel = C.conferir(leituraExemplo, registros);
    const l = rel.linhas.find((x) => x.contrato === '20512');
    assert.equal(l.status, 'ok');
    assert.equal(Number(l.valorSistema.toFixed(2)), 440);
});
