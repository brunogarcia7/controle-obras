# ControleObras

Aplicação web para gestão e controle de equipamentos de obras. Permite cadastrar
equipamentos, responsáveis e fornecedores, acompanhar alertas, exportar dados para
Excel e extrair informações de contratos por OCR (via Google Gemini). Conta também
com uma versão mobile.

## Tecnologias

- HTML, CSS e JavaScript (sem framework)
- [Supabase](https://supabase.com) para banco de dados e armazenamento
- Supabase Edge Functions (Deno) para OCR com Google Gemini e limpeza de storage
- Exportação para Excel com [SheetJS (xlsx)](https://sheetjs.com)

## Estrutura do projeto

| Pasta / arquivo        | Descrição                                               |
| ---------------------- | ------------------------------------------------------- |
| `index.html`           | Dashboard principal (desktop)                           |
| `app.html`             | Interface mobile                                        |
| `css/`                 | Estilos do dashboard e da versão mobile                 |
| `js/`                  | Lógica da aplicação (app, database, OCR, exportação...) |
| `supabase/functions/`  | Edge Functions (OCR Gemini e storage-cleanup)           |
| `tests/`               | Testes automatizados (`.mjs`)                           |
| `scripts/`             | Scripts utilitários                                     |
| `docs/`                | Imagens de preview e documentação                       |

## Como executar localmente

Por ser uma aplicação estática, basta servir a pasta com qualquer servidor HTTP.
Exemplo usando Python:

```bash
python -m http.server 8000
```

Depois abra `http://localhost:8000/index.html` no navegador.

## Testes

Os testes ficam na pasta `tests/` e usam o runner nativo do Node:

```bash
node --test tests/
```
