/* PORTAL-NEXT V2 — Prospecção: clientes com financiamento terminando.
   23/11/2026: primeira tela (pedido do Luis). 10/12/2026: andamento de cada contrato (banco aplicado às 16:05).
   10/12/2026 (Luis) — TELA REFEITA, sem mexer no banco. A tela responde "QUEM EU PROCURO HOJE?":
   - topo com 4 números grandes e clicáveis (Vendedor: Retornar hoje, Para fazer, Em negociação, Agendados;
     Gerente/Analista/Master: Retornar hoje, Para fazer, Parados, A distribuir) — substituem as faixas de aviso;
   - abas Para fazer (padrão), Agendados, Encerrados (+ Equipe para Gerente/Analista/Master, no lugar da janela);
   - "Termina em" num seletor único com a contagem; busca sempre visível; o resto atrás do botão Filtros;
   - cada cliente em 3 linhas, com "Liguei" e "Retornar em" na própria linha e o resto no "⋯";
   - detalhe em painel lateral (computador) ou tela cheia (celular), com o histórico já aberto.

   Acesso e recorte: SEMPRE no banco (prospeccao_painel / _detalhes / _revelar_documento / _atribuir / _dividir /
   _nao_contatar / _exportar / _vendedores_atribuiveis / _andamento_mudar / _resumo_equipe). Vendedor: só os contratos
   dele, sem "não contatar". Gerente: lojas e departamento dele. Analista: lojas pela vigência. Master: tudo.
   LGPD: a lista não mostra CPF/CNPJ; o documento (mascarado) e "Revelar" ficam no detalhe, e cada revelação é registrada.
   Observações: o banco apaga CPF, telefone e e-mail ao salvar; nunca vão para a exportação. */
(function () {
  'use strict';

  var FAIXAS = [
    { v: 'FINALIZOU_30', label: 'Terminou nos últimos 30 dias' },
    { v: 'PROX_30', label: 'Em até 30 dias' },
    { v: 'D31_90', label: 'De 31 a 90 dias' },
    { v: 'D91_180', label: 'De 3 a 6 meses' },
    { v: 'D181_365', label: 'De 6 a 12 meses' }
  ];
  var DEPS = [{ v: 'NOVOS', label: 'Novos' }, { v: 'SEMINOVOS', label: 'Seminovos' }];
  var TIPO_LABEL = { NOVOS_LINEAR: 'Novos Linear', NOVOS_BALAO: 'Novos Balão', SEMINOVOS_LINEAR: 'Seminovos Linear', SEMINOVOS_BALAO: 'Seminovos Balão' };
  var POR_PAGINA = 50;
  var SIT = { A_CONTATAR: 'A contatar', EM_CONTATO: 'Em contato', RETORNAR: 'Retornar em', EM_NEGOCIACAO: 'Em negociação', VENDIDO: 'Vendido',
              SEM_INTERESSE: 'Sem interesse', SEM_CONTATO: 'Sem contato', NAO_CONTATAR: 'Não contatar' };
  var MOTIVOS = { TELEFONE_ERRADO: 'telefone errado', NAO_ATENDE: 'não atende' };
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var DIAS_SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var ABAS = [{ v: 'FAZER', label: 'Para fazer' }, { v: 'AGENDADOS', label: 'Agendados' }, { v: 'ENCERRADOS', label: 'Encerrados' }, { v: 'EQUIPE', label: 'Equipe', gestor: true }];
  var FOCO_LABEL = { HOJE: 'Retornar hoje', NEGOCIACAO: 'Em negociação', PARADOS: 'Parados', DISTRIBUIR: 'A distribuir' };
  var AVISO_OBS = 'Não escreva CPF, telefone ou e-mail do cliente: se aparecerem, são apagados ao salvar.';

  var outletRef = null, S = null, buscaTimer = null;

  // ---------------------------------------------------------------- servidor
  function rpc(nome, corpo) {
    var cfg = window.NX_INTELLIGENCE_CONFIG || {};
    if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) return Promise.reject({ state: 'BACKEND_ERROR', message: 'Configuração real ausente neste ambiente.' });
    if (!window.NX_AUTH || typeof window.NX_AUTH.getAccessToken !== 'function') return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão indisponível.' });
    return window.NX_AUTH.getAccessToken().then(function (token) {
      if (!token) return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão expirada.' });
      return fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + nome, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': cfg.supabasePublishableKey, 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(corpo || {})
      }).then(function (resp) {
        return resp.json().catch(function () { return null; }).then(function (b) {
          if (resp.ok) return b;
          var code = b && b.code;
          if (resp.status === 401) return Promise.reject({ state: 'SESSION_EXPIRED', message: 'Sessão expirada. Entre de novo.' });
          if (code === '42501' || resp.status === 403) return Promise.reject({ state: 'PERMISSION_DENIED', message: (b && b.message) || 'Acesso negado.' });
          if (code === '22023') return Promise.reject({ state: 'VALIDATION', message: b.message });
          return Promise.reject({ state: 'BACKEND_ERROR', message: 'Não foi possível concluir agora. Tente novamente.' });
        });
      });
    });
  }

  // ---------------------------------------------------------------- formatos
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function brl(v) { return v == null || isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function brl0(v) { return v == null || isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }); }
  function num(v) { return Number(v || 0).toLocaleString('pt-BR'); }
  function dt(iso) { if (!iso) return '—'; var p = String(iso).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function dm(iso) { if (!iso) return '—'; var p = String(iso).slice(0, 10).split('-'); return p[2] + '/' + p[1]; }
  function mesAno(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return MESES[Number(p[1]) - 1] + '/' + p[0]; }
  function loja(code) {
    if (!code) return '—';
    if (code === 'SUZUKI GASTAO') return 'Suzuki Gastão';   // loja própria da Prospecção (não está no cadastro de lojas do Portal)
    return window.NX_STORE_DISPLAY ? window.NX_STORE_DISPLAY.storeDisplayName(code) : code;
  }
  // nome de pessoa só para EXIBIÇÃO: "AGATHA RODRIGUES" → "Agatha Rodrigues"; da/de/do/das/dos/e em minúsculas.
  var PARTICULAS = { da: 1, de: 1, do: 1, das: 1, dos: 1, e: 1 };
  function nomeP(n) {
    if (!n) return n;
    return String(n).trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR').split(' ').map(function (w, i) {
      if (i > 0 && PARTICULAS[w]) return w;
      return w.split('-').map(function (x) { return x.charAt(0).toLocaleUpperCase('pt-BR') + x.slice(1); }).join('-');
    }).join(' ');
  }
  function parseISO(iso) { var p = String(iso).slice(0, 10).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
  function addMeses(d, n) { var x = new Date(d.getFullYear(), d.getMonth() + n, 1); var ult = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(d.getDate(), ult)); return x; }
  function hoje() { var h = new Date(); return new Date(h.getFullYear(), h.getMonth(), h.getDate()); }
  function maisDias(n) { var h = hoje(); return new Date(h.getFullYear(), h.getMonth(), h.getDate() + n); }
  function isoLocal(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dataHora(iso) {
    if (!iso) return '—';
    var d = new Date(iso); if (isNaN(d)) return dt(iso);
    return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  // "hoje", "ontem", "há 3 dias" (até 6), senão dd/mm
  function quando(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return dm(iso);
    var dia = new Date(d.getFullYear(), d.getMonth(), d.getDate()), n = Math.round((hoje() - dia) / 86400000);
    if (n <= 0) return 'hoje'; if (n === 1) return 'ontem'; if (n <= 6) return 'há ' + n + ' dias';
    return dm(isoLocal(dia));
  }
  function plural(n, um, varios) { return num(n) + ' ' + (Number(n) === 1 ? um : varios); }
  function diasAte(r) { return r.dias != null ? Number(r.dias) : Math.round((parseISO(r.data_fim) - hoje()) / 86400000); }
  function terminaTxt(r) {
    var x = diasAte(r);
    if (x < -1) return 'terminou há ' + num(-x) + ' dias';
    if (x === -1) return 'terminou ontem';
    if (x === 0) return 'termina hoje';
    if (x === 1) return 'termina amanhã';
    if (x <= 60) return 'termina em ' + num(x) + ' dias';
    return 'termina em ' + dt(r.data_fim);
  }
  function balao(r) { return r.tipo && r.tipo.indexOf('BALAO') >= 0; }
  // parcelas já vencidas: 1ª vence 1 mês depois do contrato; a k-ésima, k meses depois
  function parcelasPagas(r) {
    var base = parseISO(r.data_contrato), n = Number(r.parcelas) || 0, h = hoje(), pagas = 0;
    for (var k = 1; k <= n; k++) { if (addMeses(base, k) <= h) pagas++; else break; }
    return { pagas: pagas, total: n, pct: n ? Math.round(100 * pagas / n) : 0 };
  }
  // carro curto: família + 1ª palavra do modelo ("Eclipse Cross HPE-S"); só existe depois que o detalhe foi aberto
  function carroCurto(ve) {
    if (!ve || !ve.carro) return '';
    var fam = ve.familia || '', resto = fam && ve.carro.indexOf(fam) === 0 ? ve.carro.slice(fam.length).trim() : '';
    var t = fam ? (fam + (resto ? ' ' + resto.split(/\s+/)[0] : '')) : ve.carro;
    return t.split(' ').map(function (w) { return /\d|-/.test(w) && w.length <= 6 ? w : nomeP(w); }).join(' ');
  }
  // linha 2 da lista: só o começo do modelo (até 3 palavras, antes da motorização): "Outlander Sport Hpe", "L-200 Cd Triton"
  function modeloCurto(t) {
    var out = [];
    String(t || '').trim().split(/\s+/).some(function (w) {
      if (out.length && (/^\d+[.,]\d/.test(w) || /^(\d+V|TB|AT\d*|CVT|AUT\.?)$/i.test(w))) return true;
      out.push(/\d|-/.test(w) && w.length <= 6 ? w : nomeP(w)); return out.length >= 3;
    });
    return out.join(' ');
  }
  function proximaSegunda() { var h = hoje(), dow = h.getDay(), n = ((8 - dow) % 7) || 7; return maisDias(n); }

  function gestor() { return S.dados && S.dados.perfil !== 'VENDEDOR'; }
  function podeEquipe() { return S.dados && S.dados.pode_resumo_equipe; }

  // ---------------------------------------------------------------- carga
  // aba + número clicado → filtro de andamento do banco (nenhuma regra nova: só os filtros que o painel já tem)
  function andamentoDe() {
    var f = S.filtros;
    if (f.aba === 'AGENDADOS') return 'AGENDADOS';
    if (f.aba === 'ENCERRADOS') return 'ENCERRADOS';
    if (f.foco === 'NEGOCIACAO') return 'EM_NEGOCIACAO';
    if (f.foco === 'PARADOS') return 'PARADOS';
    if (f.foco === 'DISTRIBUIR') return 'TODOS';
    return 'ABERTOS';
  }
  function vendedorDe() { return S.filtros.foco === 'DISTRIBUIR' ? 'A_DISTRIBUIR' : (S.filtros.vendedor || null); }
  function params(desloc, extra) {
    var f = S.filtros, lim = POR_PAGINA;
    // "Retornar hoje": os retornos vencidos vêm sempre primeiro na lista dos abertos — pede todos de uma vez
    if (f.foco === 'HOJE' && S.numeros) lim = Math.max(POR_PAGINA, Number(S.numeros.RETORNO_HOJE || 0));
    var p = { p_tipo: null, p_faixa: f.faixa || 'PADRAO', p_loja: f.loja || null, p_banco: null, p_vendedor: vendedorDe(),
              p_limite: lim, p_deslocamento: desloc || 0, p_abrir: !S.abriuTela, p_busca: f.busca || null, p_ocultar_novo: !!f.ocultarNovo,
              p_departamento: f.departamento || 'PADRAO',   // 'PADRAO' = o banco escolhe o departamento do usuário
              p_andamento: andamentoDe() };
    if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
    return p;
  }
  function carregar() {
    if (S.filtros.aba === 'EQUIPE') { carregarEquipe(); return Promise.resolve(); }
    S.carregando = true; S.erro = null; render();
    var pedidos = [rpc('prospeccao_painel', params(0))];
    // "Em negociação" do vendedor: o painel não conta por situação — uma chamada leve só para o número
    var precisaNeg = S.dados ? !gestor() : false;
    if (precisaNeg && S.filtros.foco !== 'NEGOCIACAO') pedidos.push(rpc('prospeccao_painel', params(0, { p_andamento: 'EM_NEGOCIACAO', p_limite: 1, p_abrir: false })));
    return Promise.all(pedidos).then(function (res) {
      var d = res[0], primeira = !S.dados;
      S.abriuTela = true; S.dados = d; S.lista = (d && d.lista) || []; S.carregando = false;
      if (d && d.departamento) S.filtros.departamento = d.departamento;
      if (S.filtros.foco === 'HOJE') S.lista = S.lista.filter(function (r) { return r.retorno_vencido; });
      // os números do topo não mudam quando a lista é recortada por "A distribuir"
      if (S.filtros.foco !== 'DISTRIBUIR' || !S.numeros) {
        var c = (d && d.andamento_contagem) || {};
        S.numeros = { ABERTOS: c.ABERTOS, AGENDADOS: c.AGENDADOS, ENCERRADOS: c.ENCERRADOS, PARADOS: c.PARADOS, RETORNO_HOJE: c.RETORNO_HOJE,
                      NEGOCIACAO: S.filtros.foco === 'NEGOCIACAO' ? d.total_filtrado : (res[1] ? res[1].total_filtrado : (S.numeros && S.numeros.NEGOCIACAO)) };
      }
      S.numeros.DISTRIBUIR = distribuirN();
      if (S.selecionadosLimpar) { S.sel = {}; S.barra = null; S.selecionadosLimpar = false; }
      if (primeira && d && !gestor()) return carregar();   // 1ª vez: agora sabe que é vendedor e busca o "Em negociação"
      render();
    }).catch(function (e) {
      S.carregando = false;
      S.erro = e && e.state === 'PERMISSION_DENIED' ? 'Seu perfil não tem acesso à Prospecção.' : ((e && e.message) || 'Não foi possível carregar agora.');
      render();
    });
  }
  function distribuirN() {
    var sv = S.dados && S.dados.sem_vendedor; if (!sv) return 0;
    var fx = S.filtros.faixa && S.filtros.faixa !== 'PADRAO' ? [S.filtros.faixa] : FAIXAS.map(function (f) { return f.v; });
    return fx.reduce(function (s, k) { return s + Number((sv[k] && sv[k].sem) || 0); }, 0);
  }
  function carregarMais() {
    if (S.carregandoMais) return;
    S.carregandoMais = true; render();
    rpc('prospeccao_painel', params(S.lista.length, { p_abrir: false })).then(function (d) {
      S.lista = S.lista.concat((d && d.lista) || []); S.carregandoMais = false; render();
    }).catch(function (e) { S.carregandoMais = false; S.msg = (e && e.message) || 'Não foi possível carregar mais.'; render(); });
  }
  function mudarFiltro(fn) { fn(S.filtros); S.sel = {}; S.barra = null; S.acao = null; S.menu = null; carregar(); }

  // ---------------------------------------------------------------- topo: título, ⋯ (exportar), 4 números, abas
  function topoHtml() {
    var d = S.dados || {}, vend = S.dados && !gestor();
    var h = '<header class="pspTopo"><div class="pspTopoTxt"><h1 class="pspTitulo">Prospecção</h1>' +
      '<p class="pspSub">' + (vend ? 'Seus clientes com financiamento terminando' : 'Clientes com financiamento terminando') + '</p></div>';
    if (d.pode_exportar) {
      h += '<div class="pspMenuWrap"><button type="button" class="pspIcone" data-acao="menu-topo" aria-haspopup="menu" aria-expanded="' + (S.menuTopo ? 'true' : 'false') + '" aria-label="Mais opções">' + NX_ICONE('mais') + '</button>' +
        (S.menuTopo ? '<div class="pspMenu pspMenuTopo" role="menu"><button type="button" role="menuitem" data-acao="exportar"' + (S.exportando ? ' disabled' : '') + '>' +
          (S.exportando ? 'Exportando…' : 'Exportar a lista (Excel)') + '</button></div>' : '') + '</div>';
    }
    return h + '</header>';
  }
  function numerosHtml() {
    var n = S.numeros || {}, f = S.filtros, vend = !gestor();
    var itens = vend
      ? [['HOJE', 'Retornar hoje', n.RETORNO_HOJE, 'urg'], ['', 'Para fazer', n.ABERTOS, ''], ['NEGOCIACAO', 'Em negociação', n.NEGOCIACAO, ''], ['AGENDADOS', 'Agendados', n.AGENDADOS, '']]
      : [['HOJE', 'Retornar hoje', n.RETORNO_HOJE, 'urg'], ['', 'Para fazer', n.ABERTOS, ''], ['PARADOS', 'Parados', n.PARADOS, 'atn'], ['DISTRIBUIR', 'A distribuir', n.DISTRIBUIR, 'atn']];
    return '<div class="pspNums" role="group" aria-label="Resumo de hoje">' + itens.map(function (it) {
      var k = it[0], ativo = k === 'AGENDADOS' ? f.aba === 'AGENDADOS' : (f.aba === 'FAZER' && (f.foco || '') === k);
      var valor = it[2] == null ? '–' : num(it[2]), tom = it[3] && Number(it[2]) ? ' is-' + it[3] : '';
      return '<button type="button" class="pspNum' + tom + (ativo ? ' isOn' : '') + '" data-acao="numero" data-v="' + k + '" aria-pressed="' + ativo + '">' +
        '<b>' + valor + '</b><span>' + it[1] + '</span></button>';
    }).join('') + '</div>';
  }
  function abasHtml() {
    var f = S.filtros, n = S.numeros || {};
    var conta = { FAZER: n.ABERTOS, AGENDADOS: n.AGENDADOS, ENCERRADOS: n.ENCERRADOS };
    return '<nav class="pspAbas" role="tablist" aria-label="Listas">' + ABAS.filter(function (a) { return !a.gestor || podeEquipe(); }).map(function (a) {
      var on = f.aba === a.v;
      return '<button type="button" role="tab" class="pspAba' + (on ? ' isOn' : '') + '" aria-selected="' + on + '" data-acao="aba" data-v="' + a.v + '">' + a.label +
        (conta[a.v] != null ? ' <span class="pspAbaN">' + num(conta[a.v]) + '</span>' : '') + '</button>';
    }).join('') + '</nav>';
  }

  // ---------------------------------------------------------------- busca, "Termina em" e Filtros
  function nAtivos() {
    var f = S.filtros, d = S.dados || {}, n = 0;
    if (gestor() && f.loja) n++;
    if (gestor() && f.vendedor) n++;
    if (f.ocultarNovo) n++;
    if ((d.departamentos || []).length > 1 && f.departamento && f.departamento !== (d.departamento_padrao || 'NOVOS')) n++;
    return n;
  }
  function contagemFaixa(fx) { var r = S.dados && S.dados.resumo && S.dados.resumo.TODOS; return Number((r && r[fx]) || 0); }
  function buscaHtml() {
    var f = S.filtros, tot = FAIXAS.reduce(function (s, x) { return s + contagemFaixa(x.v); }, 0), na = nAtivos();
    var h = '<div class="pspBuscaLinha"><input type="search" class="pspBusca" data-campo="busca" placeholder="Buscar cliente pelo nome" value="' + esc(f.busca) + '" aria-label="Buscar cliente pelo nome">' +
      '<label class="pspTermina"><span>Termina em</span><select data-campo="faixa" aria-label="Termina em">' +
      '<option value="PADRAO"' + (f.faixa === 'PADRAO' ? ' selected' : '') + '>Todos os prazos (' + num(tot) + ')</option>' +
      FAIXAS.map(function (x) { return '<option value="' + x.v + '"' + (f.faixa === x.v ? ' selected' : '') + '>' + x.label + ' (' + num(contagemFaixa(x.v)) + ')</option>'; }).join('') +
      '</select></label>' +
      '<button type="button" class="pspFiltrosBtn' + (S.filtrosAbertos ? ' isOn' : '') + '" data-acao="filtros" aria-expanded="' + !!S.filtrosAbertos + '">Filtros' + (na ? ' <span class="pspBadge">' + na + '</span>' : '') + '</button></div>';
    if (S.filtrosAbertos) h += filtrosPainelHtml();
    return h;
  }
  function filtrosPainelHtml() {
    var f = S.filtros, d = S.dados || {}, fl = d.filtros || {}, deps = d.departamentos || [];
    var h = '<div class="pspFundoFolha" data-acao="fechar-filtros"></div><section class="pspFiltrosPainel" role="dialog" aria-label="Filtros"><div class="pspFolhaTopo"><h2>Filtros</h2>' +
      '<button type="button" class="pspIcone" data-acao="fechar-filtros" aria-label="Fechar">' + NX_ICONE('fechar') + '</button></div><div class="pspFiltrosCampos">';
    if (deps.length > 1) {
      h += '<div class="pspCampo"><span>Departamento</span><div class="pspChave" role="group" aria-label="Departamento">' + DEPS.map(function (x) {
        var on = f.departamento === x.v; return '<button type="button" class="pspChaveOp' + (on ? ' isOn' : '') + '" data-acao="dep" data-v="' + x.v + '" aria-pressed="' + on + '">' + x.label + '</button>';
      }).join('') + '</div></div>';
    }
    if (gestor()) {
      h += '<label class="pspCampo"><span>Loja</span><select data-campo="loja"><option value="">Todas as lojas</option>' +
        (fl.lojas || []).map(function (l) { return '<option value="' + esc(l) + '"' + (f.loja === l ? ' selected' : '') + '>' + esc(loja(l)) + '</option>'; }).join('') + '</select></label>';
      h += '<label class="pspCampo"><span>Vendedor</span><select data-campo="vendedor"><option value="">Todos os vendedores</option>' +
        '<option value="SEM_VENDEDOR"' + (f.vendedor === 'SEM_VENDEDOR' ? ' selected' : '') + '>Sem vendedor</option>' +
        '<option value="VENDEDOR_SAIU"' + (f.vendedor === 'VENDEDOR_SAIU' ? ' selected' : '') + '>Vendedor que saiu</option>' +
        (fl.vendedores || []).slice().sort(function (a, b) { return nomeP(a.nome).localeCompare(nomeP(b.nome), 'pt-BR'); }).map(function (v) {
          return '<option value="' + esc(v.id) + '"' + (f.vendedor === v.id ? ' selected' : '') + '>' + esc(nomeP(v.nome)) + '</option>'; }).join('') + '</select></label>';
    }
    h += '<label class="pspCampo pspInterruptor"><input type="checkbox" data-campo="ocultarNovo"' + (f.ocultarNovo ? ' checked' : '') + '><span>Ocultar quem já fez contrato novo</span></label>';
    h += '</div><div class="pspFolhaAcoes">' + (nAtivos() ? '<button type="button" class="modBtn modBtnSecondary" data-acao="limpar-filtros">Limpar filtros</button>' : '') +
      '<button type="button" class="modBtn modBtnPrimary" data-acao="fechar-filtros">Pronto</button></div></section>';
    return h;
  }
  // recorte ativo (número clicado ou vendedor vindo da aba Equipe), com o "Dividir" dentro do "A distribuir"
  function recorteHtml() {
    var f = S.filtros, partes = [];
    if (f.aba === 'FAZER' && f.foco) partes.push('<span class="pspRecorteTxt">Mostrando só: <b>' + FOCO_LABEL[f.foco] + '</b></span>' +
      '<button type="button" class="pspLink" data-acao="numero" data-v="">Ver todos</button>' +
      (f.foco === 'DISTRIBUIR' && Number(S.numeros && S.numeros.DISTRIBUIR) ? '<button type="button" class="modBtn modBtnPrimary pspBtnM" data-acao="dividir">Dividir entre a equipe</button>' : ''));
    if (gestor() && f.vendedor && f.foco !== 'DISTRIBUIR') {
      var vs = (S.dados.filtros && S.dados.filtros.vendedores) || [], nome = f.vendedor === 'SEM_VENDEDOR' ? 'sem vendedor' : (f.vendedor === 'VENDEDOR_SAIU' ? 'de vendedor que saiu' : '');
      if (!nome) { var achou = vs.filter(function (x) { return x.id === f.vendedor; })[0]; nome = 'de ' + (achou ? nomeP(achou.nome) : 'um vendedor'); }
      partes.push('<span class="pspRecorteTxt">Clientes <b>' + esc(nome) + '</b></span><button type="button" class="pspLink" data-acao="limpar-vendedor">Ver todos os vendedores</button>');
    }
    if (!partes.length) return '';
    return '<div class="pspRecorte" role="status">' + partes.join('') + '</div>';
  }

  // ---------------------------------------------------------------- linha do cliente (3 linhas + ações)
  function situacaoTxt(r) {
    var s = r.situacao || 'A_CONTATAR', p = [];
    if (r.nao_contatar) return '<span class="pspSit is-red">Não contatar</span>';
    if (s === 'RETORNAR') p.push(r.retorno_vencido ? '<span class="pspSit is-red">Retornar hoje</span>' : '<span class="pspSit">Retornar em ' + dm(r.retornar_em) + ' (' + DIAS_SEM[parseISO(r.retornar_em).getDay()] + ')</span>');
    else if (s === 'VENDIDO') p.push('<span class="pspSit is-ok">Vendido</span>' + (r.vendido_confirmado ? ' · confirmado pela base' : ' · aguardando a base'));
    else if (s === 'EM_NEGOCIACAO') p.push('<span class="pspSit is-ok">Em negociação</span>');
    else p.push('<span class="pspSit">' + esc(SIT[s] || s) + '</span>');
    if (r.tentativas && s !== 'VENDIDO') p.push(plural(r.tentativas, 'tentativa', 'tentativas') + (r.ultima_tentativa_em ? ' · última ' + quando(r.ultima_tentativa_em) : ''));
    if ((s === 'SEM_INTERESSE' || s === 'SEM_CONTATO') && r.reabrir_em) p.push('volta em ' + dm(r.reabrir_em) + '/' + String(r.reabrir_em).slice(0, 4));
    if (r.parado && gestor()) p.push('<span class="pspAtn">' + (s === 'VENDIDO' ? 'sem confirmação' : 'parado') + ' há ' + plural(r.dias_sem_mudanca, 'dia', 'dias') + '</span>');
    if (r.ja_fez_novo) p.push('<span class="pspAtn">já fez contrato novo</span>');
    return p.join(' · ');
  }
  function vendedorTxt(r) {
    if (!r.vendedor) return '<span class="pspAtn">A distribuir</span>';
    if (r.vendedor_saiu) return esc(nomeP(r.vendedor)) + ' <span class="pspAtn">(saiu)</span>';
    return esc(nomeP(r.vendedor));
  }
  function linha2(r) {
    // 11/12: o modelo vem na lista (painel com 'carro'); sem ele, o do + Detalhes já aberto
    var det = S.det[r.op_codigo], carro = r.carro ? modeloCurto(r.carro) : (det && det.dados ? carroCurto(det.dados.veiculo) : '');
    return (carro ? esc(carro) + ' · ' : '') + '<b>' + brl0(r.valor_parcela) + '</b>/mês' + (balao(r) && r.balao_valor != null ? ' · final <b class="pspOuro">' + brl0(r.balao_valor) + '</b>' : '');
  }
  function cartaoHtml(r) {
    var g = gestor(), op = r.op_codigo, x = diasAte(r), aberto = S.aberto === op;
    var h = '<article class="pspItem' + (S.sel[op] ? ' isSel' : '') + (aberto ? ' isAberto' : '') + '" data-op="' + esc(op) + '">';
    if (g) h += '<label class="pspSelCaixa"><input type="checkbox" class="pspSel" data-acao="sel" data-op="' + esc(op) + '"' + (S.sel[op] ? ' checked' : '') + ' aria-label="Selecionar ' + esc(r.cliente) + '"></label>';
    h += '<button type="button" class="pspItemAbre" data-acao="abrir" data-op="' + esc(op) + '" aria-label="Ver detalhes de ' + esc(r.cliente || 'cliente') + '">' +
      '<span class="pspL1"><span class="pspNome">' + esc(nomeP(r.cliente) || 'Cliente sem nome') + '</span><span class="pspFim' + (x <= 0 ? ' is-red' : (x <= 30 ? ' is-quente' : '')) + '">' + terminaTxt(r) + '</span></span>' +
      '<span class="pspL2">' + linha2(r) + '</span>' +
      '<span class="pspL3"><span class="pspL3Sit">' + situacaoTxt(r) + '</span>' + (g ? '<span class="pspL3Vend">' + vendedorTxt(r) + '</span>' : '') + '</span></button>';
    h += '<div class="pspItemAcoes">' + acoesLinhaHtml(r) + '</div>';
    if (S.acao && S.acao.op === op && !aberto) h += '<div class="pspItemPainel">' + acaoPainelHtml(r) + '</div>';
    return h + '</article>';
  }
  function acoesLinhaHtml(r) {
    var op = esc(r.op_codigo), h = '';
    if (r.pode_mudar !== false && !r.nao_contatar) {
      var a = S.acao && S.acao.op === r.op_codigo ? S.acao.tipo : '';
      h += '<button type="button" class="pspBtn pspBtnForte' + (a === 'LIGUEI' ? ' isOn' : '') + '" data-acao="liguei" data-op="' + op + '" aria-expanded="' + (a === 'LIGUEI') + '">Liguei</button>' +
        '<button type="button" class="pspBtn' + (a === 'RETORNAR' ? ' isOn' : '') + '" data-acao="retornar" data-op="' + op + '" aria-expanded="' + (a === 'RETORNAR') + '">Retornar em</button>';
    } else {
      h += '<button type="button" class="pspBtn" data-acao="abrir" data-op="' + op + '">Ver detalhes</button>';
    }
    h += '<div class="pspMenuWrap"><button type="button" class="pspBtn pspBtnMais" data-acao="menu" data-op="' + op + '" aria-haspopup="menu" aria-expanded="' + (S.menu === r.op_codigo) + '" aria-label="Mais ações">' + NX_ICONE('mais') + '</button>' +
      (S.menu === r.op_codigo ? menuHtml(r) : '') + '</div>';
    return h;
  }
  function menuHtml(r) {
    var op = esc(r.op_codigo), d = S.dados || {}, itens = [], tent = Number(r.tentativas) || 0;
    if (r.pode_mudar !== false && !r.nao_contatar && r.situacao !== 'SEM_CONTATO') itens.push('<button type="button" role="menuitem" data-acao="sem-contato" data-op="' + op + '">Sem contato' + (tent < 3 ? ' <span class="pspMenuDica">não atende: só com 3 tentativas</span>' : '') + '</button>');
    if (d.pode_nao_contatar) itens.push('<button type="button" role="menuitem" data-acao="nao-contatar" data-op="' + op + '" data-v="' + (r.nao_contatar ? '0' : '1') + '">' + (r.nao_contatar ? 'Voltar a contatar' : 'Marcar não contatar') + '</button>');
    if (gestor() && d.pode_atribuir) itens.push('<button type="button" role="menuitem" data-acao="trocar" data-op="' + op + '">' + (r.vendedor_id ? 'Trocar vendedor' : 'Atribuir a um vendedor') + '</button>');
    itens.push('<button type="button" role="menuitem" data-acao="abrir" data-op="' + op + '">Ver detalhes</button>');
    return '<div class="pspFundoMenu" data-acao="fechar-menu"></div><div class="pspMenu" role="menu" aria-label="Mais ações">' +
      '<div class="pspMenuCab">' + esc(nomeP(r.cliente)) + '</div>' + itens.join('') + '</div>';
  }

  // ---------------------------------------------------------------- painéis de ação (na linha ou no detalhe)
  function obsHtml(A) {
    return '<label class="pspObs"><span>Observação <span class="pspOpc">(opcional)</span></span>' +
      '<textarea rows="2" maxlength="200" data-campo="obs" placeholder="Ex.: pediu proposta do modelo novo; prefere contato à tarde">' + esc(A.obs || '') + '</textarea>' +
      '<span class="pspObsAviso">' + AVISO_OBS + ' <span class="pspObsConta">' + num((A.obs || '').length) + '/200</span></span></label>';
  }
  function datasHtml(A) {
    var am = maisDias(1), t3 = maisDias(3), seg = proximaSegunda(), lim = maisDias(365);
    var op = function (d, rot) { var v = isoLocal(d); return '<button type="button" class="pspOpcao" data-acao="data-rapida" data-v="' + v + '"' + (A.enviando ? ' disabled' : '') + '>' + rot + '<small>' + DIAS_SEM[d.getDay()] + ' ' + dm(v) + '</small></button>'; };
    return '<div class="pspOpcoes pspOpcoes4">' + op(am, 'Amanhã') + op(t3, 'Em 3 dias') + op(seg, 'Próxima semana') +
      '<button type="button" class="pspOpcao' + (A.outra ? ' isOn' : '') + '" data-acao="outra-data"' + (A.enviando ? ' disabled' : '') + '>Outra data<small>escolher</small></button></div>' +
      (A.outra ? '<div class="pspOutra"><input type="date" data-campo="data" min="' + isoLocal(am) + '" max="' + isoLocal(lim) + '" value="' + esc(A.data || '') + '" aria-label="Data do retorno">' +
        '<button type="button" class="pspBtn pspBtnForte" data-acao="salvar-data"' + (A.enviando ? ' disabled' : '') + '>Salvar retorno</button></div>' : '');
  }
  function acaoPainelHtml(r) {
    var A = S.acao, h = '', tent = Number(r.tentativas) || 0;
    if (A.tipo === 'LIGUEI' && A.passo !== 'SIM' && A.passo !== 'DATA') {
      h += '<p class="pspPergunta">Conseguiu falar?</p>' + obsHtml(A) +
        '<div class="pspOpcoes pspOpcoes2"><button type="button" class="pspOpcao pspOpcaoSim" data-acao="falou" data-v="1"' + (A.enviando ? ' disabled' : '') + '>Sim, falei</button>' +
        '<button type="button" class="pspOpcao" data-acao="falou" data-v="0"' + (A.enviando ? ' disabled' : '') + '>Não atendeu<small>conta 1 tentativa</small></button></div>';
    } else if (A.tipo === 'LIGUEI' && A.passo === 'SIM') {
      h += '<p class="pspPergunta">Como ficou?</p>' + obsHtml(A) +
        '<div class="pspOpcoes pspOpcoes4">' + [['EM_NEGOCIACAO', 'Em negociação'], ['VENDIDO', 'Vendido'], ['SEM_INTERESSE', 'Sem interesse'], ['RETORNAR', 'Retornar em']].map(function (x) {
          return '<button type="button" class="pspOpcao" data-acao="resultado" data-v="' + x[0] + '"' + (A.enviando ? ' disabled' : '') + '>' + x[1] + '</button>';
        }).join('') + '</div>';
    } else if (A.passo === 'DATA' || A.tipo === 'RETORNAR') {
      h += '<p class="pspPergunta">Retornar quando?</p>' + obsHtml(A) + datasHtml(A);
    } else if (A.tipo === 'SEM_CONTATO') {
      var pode = tent >= 3;
      h += '<p class="pspPergunta">Por que ficou sem contato?</p>' + obsHtml(A) +
        '<div class="pspOpcoes pspOpcoes2"><button type="button" class="pspOpcao" data-acao="motivo" data-v="NAO_ATENDE"' + (pode && !A.enviando ? '' : ' disabled') + '>Não atende<small>' +
        (pode ? plural(tent, 'tentativa', 'tentativas') : 'só depois de 3 tentativas (tem ' + num(tent) + ')') + '</small></button>' +
        '<button type="button" class="pspOpcao" data-acao="motivo" data-v="TELEFONE_ERRADO"' + (A.enviando ? ' disabled' : '') + '>Telefone errado</button></div>' +
        '<p class="pspNota">Volta para "A contatar" daqui a 6 meses.</p>';
    } else if (A.tipo === 'TROCAR') {
      var vs = A.vendedores;
      h += '<p class="pspPergunta">' + (r.vendedor_id ? 'Trocar o vendedor' : 'Atribuir a um vendedor') + '</p>' +
        '<div class="pspOutra"><select data-campo="trocarVend" aria-label="Vendedor"><option value="">' + (vs ? 'Escolha o vendedor…' : (A.erroVend ? esc(A.erroVend) : 'Carregando…')) + '</option>' +
        (vs || []).map(function (x) { return '<option value="' + esc(x.id) + '"' + (A.vend === x.id ? ' selected' : '') + '>' + esc(nomeP(x.nome)) + '</option>'; }).join('') + '</select>' +
        '<button type="button" class="pspBtn pspBtnForte" data-acao="confirmar-trocar"' + (A.enviando ? ' disabled' : '') + '>' + (r.vendedor_id ? 'Trocar' : 'Atribuir') + '</button></div>' +
        (r.vendedor_origem === 'ATRIBUICAO' ? '<button type="button" class="pspLink" data-acao="tirar-um" data-op="' + esc(r.op_codigo) + '">Tirar a atribuição (volta para o vendedor da venda)</button>' : '');
    }
    if (A.erro) h += '<div class="modErrorState pspErro" role="alert">' + esc(A.erro) + '</div>';
    return '<div class="pspAcao" role="group" aria-label="Registrar andamento">' + h +
      '<div class="pspAcaoRodape">' + (A.passo === 'SIM' || A.passo === 'DATA' ? '<button type="button" class="pspLink" data-acao="voltar-passo">Voltar</button>' : '<span></span>') +
      '<button type="button" class="pspLink" data-acao="cancelar-acao">' + (A.enviando ? 'Salvando…' : 'Cancelar') + '</button></div></div>';
  }
  function iniciarAcao(op, tipo) {
    var mesmo = S.acao && S.acao.op === op && S.acao.tipo === tipo && !(S.aberto === op);
    S.menu = null;
    S.acao = mesmo ? null : { op: op, tipo: tipo, passo: '', obs: (S.acao && S.acao.op === op && S.acao.obs) || '' };
    if (S.acao && tipo === 'TROCAR') {
      var r = contrato(op);
      vendedoresDe(r.loja, r.departamento).then(function (l) { if (S.acao && S.acao.op === op) { S.acao.vendedores = l || []; render(); } })
        .catch(function (e) { if (S.acao && S.acao.op === op) { S.acao.erroVend = (e && e.message) || 'Não foi possível carregar'; render(); } });
    }
    render();
    var alvo = outletRef.querySelector('.pspAcao .pspOpcao:not([disabled]), .pspAcao select');
    if (alvo && window.innerWidth > 760) try { alvo.focus({ preventScroll: true }); } catch (e) { /* */ }
  }
  // "Não atendeu" / "+ tentativa": a situação só muda quando precisa (A contatar e encerrados viram Em contato)
  function corpoTentativa(r, obs) {
    var s = r.situacao || 'A_CONTATAR', para = s;
    if (s === 'A_CONTATAR' || s === 'VENDIDO' || s === 'SEM_CONTATO' || s === 'SEM_INTERESSE') para = 'EM_CONTATO';
    if (s === 'RETORNAR' && r.retorno_vencido) para = 'EM_CONTATO';   // o retorno de hoje já aconteceu
    return { p_op: r.op_codigo, p_situacao: para, p_observacao: obs || null, p_tentativa: true, p_retornar_em: para === 'RETORNAR' ? r.retornar_em : null, p_motivo: null };
  }
  function salvarAcao(corpo) {
    var A = S.acao, op = corpo.p_op; if (!A) return;
    A.enviando = true; A.erro = null; render();
    rpc('prospeccao_andamento_mudar', corpo).then(function (res) {
      var p = corpo.p_situacao, txt;
      if (p === 'RETORNAR') txt = 'Retorno marcado para ' + dt(corpo.p_retornar_em) + '. O cliente sai de "Para fazer" e volta sozinho no dia.';
      else if (corpo.p_tentativa && p === (contrato(op) || {}).situacao) txt = 'Tentativa registrada.';
      else txt = (SIT[p] || p) + (corpo.p_tentativa ? ' · tentativa registrada' : '') + '.';
      if (p === 'SEM_INTERESSE' || p === 'SEM_CONTATO') txt += ' Volta para "A contatar" daqui a 6 meses.';
      if (p === 'VENDIDO') txt += ' Fica aguardando a confirmação da base (contrato novo do cliente).';
      if (res && res.observacao_mascarada) txt += ' Apagamos da observação o CPF, telefone ou e-mail.';
      S.msg = { txt: nomeP((contrato(op) || {}).cliente || '') + ': ' + txt, tom: 'ok' };
      S.acao = null; delete S.det[op];
      if (S.aberto === op) carregarDetalhe(op);
      if (S.equipe && S.equipe.dados) S.equipe.velho = true;
      return carregar();
    }).catch(function (e) { if (S.acao) { S.acao.enviando = false; S.acao.erro = (e && e.message) || 'Não foi possível salvar.'; render(); } });
  }

  // ---------------------------------------------------------------- detalhe (painel lateral / tela cheia)
  function fraseAbordagem(r, d) {
    var fin = d && d.financiamento || {}, ve = d && d.veiculo, v = d && d.venda, p = [];
    if (ve && ve.carro) {
      var qd = (v && v.data_venda) || r.data_contrato;
      p.push('Comprou um <b>' + esc(carroCurto(ve)) + '</b> em ' + mesAno(qd) + (ve.valor != null ? ' por ' + brl0(ve.valor) : '') +
        (ve.entrada != null ? ', com ' + (ve.entrada_aproximada ? 'cerca de ' : '') + brl0(ve.entrada) + ' de entrada' : '') + '.');
    } else {
      p.push('Financiou ' + (fin.valor_financiado != null ? brl0(fin.valor_financiado) : 'o carro') + ' em ' + mesAno(r.data_contrato) + (r.banco ? ' pelo ' + esc(r.banco) : '') + '.');
    }
    p.push('Paga <b>' + num(r.parcelas) + '× ' + brl0(r.valor_parcela) + '</b>' + (balao(r) && r.balao_valor != null ? ' e tem parcela final de <b>' + brl0(r.balao_valor) + '</b> em ' + dt(r.balao_data) : '') + '.');
    var x = diasAte(r);
    p.push(x < 0 ? 'Terminou em <b>' + dt(r.data_fim) + '</b>.' : 'Termina em <b>' + dt(r.data_fim) + '</b>' + (x <= 60 ? ' (' + (x === 0 ? 'hoje' : x === 1 ? 'amanhã' : 'em ' + num(x) + ' dias') + ')' : '') + '.');
    return p.join(' ');
  }
  function historicoHtml(hist) {
    if (!hist.length) return '<p class="pspNota">Nenhum registro ainda.</p>';
    return '<ol class="pspLinhaTempo">' + hist.map(function (x) {
      var quem = x.origem === 'BASE' ? 'Base de vendas' : (x.origem === 'ROTINA' ? 'Rotina automática' : esc(nomeP(x.por) || '—'));
      var mud = x.de && x.de !== x.para ? esc(SIT[x.de] || x.de) + ' ' + NX_ICONE('seta-direita') + ' <b>' + esc(SIT[x.para] || x.para) + '</b>' : '<b>' + esc(SIT[x.para] || x.para) + '</b>';
      var extra = [];
      if (x.tentativa) extra.push('tentativa de contato');
      if (x.retornar_em) extra.push('retornar em ' + dt(x.retornar_em));
      if (x.motivo) extra.push(MOTIVOS[x.motivo] || x.motivo);
      return '<li><div class="pspLTQuando">' + dataHora(x.em) + ' · ' + quem + '</div><div class="pspLTO">' + mud + (extra.length ? ' · ' + extra.join(' · ') : '') + '</div>' +
        (x.observacao ? '<q class="pspLTObs">' + esc(x.observacao) + '</q>' : '') + '</li>';
    }).join('') + '</ol>';
  }
  function detalheHtml() {
    var op = S.aberto; if (!op) return '';
    var r = contrato(op); if (!r) return '';
    var d = S.det[op], g = gestor(), D = S.dados || {};
    var h = '<div class="pspFundoDet" data-acao="fechar-det"></div><aside class="pspDetPainel" role="dialog" aria-modal="false" aria-labelledby="pspDetTit">' +
      '<header class="pspDetTopo"><button type="button" class="pspVoltar" data-acao="fechar-det" aria-label="Voltar para a lista">' + NX_ICONE('seta-esquerda') + '<span> Voltar</span></button>' +
      '<div class="pspDetTit"><h2 id="pspDetTit">' + esc(nomeP(r.cliente) || 'Cliente') + '</h2><p>' + terminaTxt(r) + (g ? ' · ' + vendedorTxt(r) : '') + '</p></div>' +
      '<button type="button" class="pspIcone pspFechar" data-acao="fechar-det" aria-label="Fechar">' + NX_ICONE('fechar') + '</button></header><div class="pspDetCorpo">';
    if (!d) return h + '<div class="modLoadingState">Carregando…</div></div></aside>';
    if (d.erro) return h + '<div class="modErrorState">' + esc(d.erro) + '</div></div></aside>';
    var dd = d.dados || {}, fin = dd.financiamento || {}, ve = dd.veiculo, v = dd.venda, a = dd.andamento || {}, hist = dd.historico || [];
    h += msgHtml() + '<p class="pspFrase">' + fraseAbordagem(r, dd) + '</p>';
    // andamento: situação + ações
    h += '<section class="pspDetSec pspDetAnd"><p class="pspDetSit">' + situacaoTxt(r) + '</p>';
    if (r.nao_contatar) h += '<p class="pspNota">Cliente marcado para não contatar: o andamento não muda enquanto a marca estiver ativa.</p>';
    else if (r.pode_mudar === false) h += '<p class="pspNota">Venda confirmada pela base' + (a.vendido_data ? ' (contrato novo de ' + dt(a.vendido_data) + ')' : '') + (a.vendido_por ? ', vendida por ' + esc(nomeP(a.vendido_por)) : ', vendedor não identificado') + '. O andamento está encerrado.</p>';
    else {
      var t = S.acao && S.acao.op === op ? S.acao.tipo : '';
      h += '<div class="pspDetAcoes"><button type="button" class="pspBtn pspBtnForte' + (t === 'LIGUEI' ? ' isOn' : '') + '" data-acao="liguei" data-op="' + esc(op) + '">Liguei</button>' +
        '<button type="button" class="pspBtn' + (t === 'RETORNAR' ? ' isOn' : '') + '" data-acao="retornar" data-op="' + esc(op) + '">Retornar em</button></div>';
      if (S.acao && S.acao.op === op && (S.acao.tipo === 'LIGUEI' || S.acao.tipo === 'RETORNAR')) h += acaoPainelHtml(r);
    }
    h += '</section>';
    // histórico em linha do tempo, já aberto
    h += '<section class="pspDetSec"><h3>Histórico</h3>' + historicoHtml(hist) + '</section>';
    // financiamento e veículo
    var pg = parcelasPagas(r);
    h += '<section class="pspDetSec pspDetDados"><h3>Financiamento</h3><dl>' +
      '<dt>Parcelas</dt><dd>' + num(pg.pagas) + ' de ' + num(pg.total) + ' pagas' + (balao(r) ? ' + parcela final' : '') + '</dd>' +
      '<dt>Valor financiado</dt><dd>' + brl(fin.valor_financiado) + (fin.valor_financiado_fonte === 'COM_TARIFAS' ? ' <span class="pspNotaIn">com tarifas</span>' : '') + '</dd>' +
      '<dt>Prazo e parcela</dt><dd>' + num(fin.prazo) + '× ' + brl(fin.valor_parcela) + '</dd>' +
      (balao(r) ? '<dt>Parcela final</dt><dd class="pspOuro">' + brl(fin.balao_valor) + ' em ' + dt(fin.balao_data) + '</dd>' : '') +
      '<dt>Plano</dt><dd>' + esc(TIPO_LABEL[r.tipo] || r.tipo || '—') + '</dd>' +
      '<dt>Banco</dt><dd>' + esc(fin.banco || r.banco || '—') + '</dd>' +
      '<dt>Contrato</dt><dd>' + dt(fin.data_contrato) + (fin.data_contrato_estimada ? ' <span class="pspNotaIn">estimada</span>' : '') + '</dd>' +
      '<dt>Fim</dt><dd>' + dt(fin.data_fim || r.data_fim) + '</dd>' +
      '<dt>Loja</dt><dd>' + esc(loja(r.loja)) + '</dd></dl></section>' +
      '<section class="pspDetSec pspDetDados"><h3>Veículo</h3>' + (ve ? '<dl><dt>Carro</dt><dd>' + esc(ve.carro || '—') + '</dd><dt>Valor do veículo</dt><dd>' + brl(ve.valor) + (v && v.data_venda ? ' <span class="pspNotaIn">venda em ' + dt(v.data_venda) + '</span>' : '') + '</dd>' +
        (ve.entrada != null ? '<dt>Entrada</dt><dd>' + brl(ve.entrada) + (ve.entrada_aproximada ? ' <span class="pspNotaIn">aproximada</span>' : '') + '</dd>' : '') +
        (g && r.ligacao ? '<dt>Ligação</dt><dd>' + (r.ligacao === 'FANDI' ? 'pelo vendedor informado no FANDI' : 'pelo ' + (r.ligacao === 'DOCUMENTO' ? 'documento' : 'nome') + ' do cliente') + '</dd>' : '') + '</dl>'
        : '<p class="pspNota">Dados do veículo não disponíveis para este contrato.</p>') + '</section>';
    // documento e vendedor (no fim)
    h += '<section class="pspDetSec pspDetFim"><div class="pspDoc">' +
      (d.revelado ? '<span class="pspDocTxt">' + esc(d.revelado) + '</span> <span class="pspNotaIn">consulta registrada</span>'
        : (r.pode_revelar ? '<span class="pspDocTxt">' + esc(r.documento || '') + '</span><button type="button" class="pspBtn" data-acao="revelar" data-op="' + esc(op) + '">Revelar ' + (r.pj ? 'CNPJ' : 'CPF') + '</button>'
          : '<span class="pspNota">Documento não disponível para este contrato.</span>')) + '</div>';
    var podeAnd = !r.nao_contatar && r.pode_mudar !== false && r.situacao !== 'SEM_CONTATO', podeTroca = g && D.pode_atribuir, podeNC = g && D.pode_nao_contatar;
    if (podeAnd || podeTroca || podeNC) {
      h += '<div class="pspDetVend">' +
        (podeTroca ? '<button type="button" class="pspBtn" data-acao="trocar" data-op="' + esc(op) + '">' + (r.vendedor_id ? 'Trocar vendedor' : 'Atribuir a um vendedor') + '</button>' : '') +
        (podeNC ? '<button type="button" class="pspBtn" data-acao="nao-contatar" data-op="' + esc(op) + '" data-v="' + (r.nao_contatar ? '0' : '1') + '">' + (r.nao_contatar ? 'Voltar a contatar' : 'Marcar não contatar') + '</button>' : '') +
        (podeAnd ? '<button type="button" class="pspBtn" data-acao="sem-contato" data-op="' + esc(op) + '">Sem contato</button>' : '') + '</div>';
      if (S.acao && S.acao.op === op && (S.acao.tipo === 'TROCAR' || S.acao.tipo === 'SEM_CONTATO')) h += acaoPainelHtml(r);
    }
    return h + '</section></div></aside>';
  }
  function carregarDetalhe(op) {
    rpc('prospeccao_detalhes', { p_op: op }).then(function (d) {
      var antes = S.det[op]; S.det[op] = { dados: d, revelado: antes && antes.revelado };
      // o detalhe é a fonte mais nova do andamento: atualiza o contrato guardado (ele pode ter saído da lista ao salvar)
      var r = contrato(op), a = d && d.andamento;
      if (r && a) {
        ['situacao', 'tentativas', 'ultima_tentativa_em', 'retornar_em', 'reabrir_em', 'vendido_confirmado'].forEach(function (k) { r[k] = a[k]; });
        r.retorno_vencido = a.situacao === 'RETORNAR' && !!a.retornar_em && String(a.retornar_em).slice(0, 10) <= isoLocal(hoje()) && !r.nao_contatar;
        r.pode_mudar = !r.nao_contatar && !(a.situacao === 'VENDIDO' && a.vendido_confirmado);
      }
      render();
    })
      .catch(function (e) { S.det[op] = { erro: (e && e.message) || 'Não foi possível abrir os detalhes.' }; render(); });
  }
  function abrir(op) {
    S.menu = null;
    if (S.acao && S.acao.op !== op) S.acao = null;
    S.aberto = op; S.voltarFoco = op;
    if (!S.det[op] || S.det[op].erro) { S.det[op] = null; carregarDetalhe(op); }
    render();
    var b = outletRef.querySelector('.pspDetPainel .pspVoltar'); if (b) try { b.focus({ preventScroll: true }); } catch (e) { /* */ }
  }
  function fecharDetalhe() {
    var op = S.aberto; S.aberto = null; if (S.acao && S.acao.op === op) S.acao = null; render();
    var el = op && outletRef.querySelector('.pspItem[data-op="' + op + '"] .pspItemAbre'); if (el) try { el.focus({ preventScroll: true }); } catch (e) { /* */ }
  }

  // ---------------------------------------------------------------- lista
  function listaHtml() {
    var d = S.dados, total = Number(d.total_filtrado || 0), g = gestor(), f = S.filtros;
    if (f.foco === 'HOJE') total = S.lista.length;
    if (!S.lista.length) {
      if (f.foco === 'HOJE') return estado('Nenhum retorno marcado para hoje.', 'Veja os outros clientes em "Para fazer".');
      if (f.foco === 'NEGOCIACAO') return estado('Nenhum cliente em negociação.', 'Quando um cliente pedir proposta, use "Liguei" ' + NX_ICONE('seta-direita') + ' "Em negociação".');
      if (f.foco === 'PARADOS') return estado('Nenhum contrato parado.', 'Parado: 7 dias sem mudança (15 em negociação; 60 para venda sem confirmação da base).');
      if (f.foco === 'DISTRIBUIR') return estado('Nada a distribuir.', 'Todos os contratos têm vendedor ativo.');
      if (f.aba === 'AGENDADOS') return estado('Nenhum retorno agendado.', 'Ao marcar "Retornar em", o cliente sai de "Para fazer" e volta sozinho no dia.');
      if (f.aba === 'ENCERRADOS') return estado('Nenhum contrato encerrado.', 'Vendido, sem interesse, sem contato e não contatar aparecem aqui.');
      if (f.busca) return estado('Nenhum cliente com esse nome.', 'Confira a grafia ou mude o prazo em "Termina em".');
      if (!g) return estado('Nada para fazer agora.', 'Quando um cliente seu estiver perto do fim do financiamento, ele aparece aqui.');
      return estado('Nenhum contrato com estes filtros.', 'Mude o prazo ou limpe os filtros.');
    }
    var todosSel = S.lista.every(function (r) { return S.sel[r.op_codigo]; }), h = '';
    if (g) h += '<div class="pspListaCab"><label class="pspSelTodos"><input type="checkbox" class="pspSel" data-acao="sel-todos"' + (todosSel ? ' checked' : '') + '> Selecionar os ' + num(S.lista.length) + ' mostrados</label></div>';
    h += '<div class="pspLista">' + S.lista.map(cartaoHtml).join('') + '</div>';
    h += '<div class="pspMais"><span>Mostrando ' + num(S.lista.length) + ' de ' + num(total) + (f.aba === 'FAZER' ? ' · retornos de hoje primeiro, depois quem termina primeiro' : '') + '</span>' +
      (S.lista.length < total && f.foco !== 'HOJE' ? '<button type="button" class="pspBtn" data-acao="mais"' + (S.carregandoMais ? ' disabled' : '') + '>' + (S.carregandoMais ? 'Carregando…' : 'Carregar mais') + '</button>' : '') + '</div>';
    return h;
  }
  function estado(t, s) { return '<div class="pspEstado"><b>' + t + '</b><span>' + s + '</span></div>'; }

  // ---------------------------------------------------------------- aba Equipe (Gerente, Analista e Master)
  function periodoDe(k) {
    var h = hoje(), ini, fim = h;
    if (k === 'MES_PASSADO') { ini = new Date(h.getFullYear(), h.getMonth() - 1, 1); fim = new Date(h.getFullYear(), h.getMonth(), 0); }
    else if (k === '90') ini = new Date(h.getTime() - 89 * 86400000);
    else if (k === '365') ini = new Date(h.getTime() - 365 * 86400000);
    else ini = new Date(h.getFullYear(), h.getMonth(), 1);
    return { ini: isoLocal(ini), fim: isoLocal(fim) };
  }
  function carregarEquipe() {
    var k = (S.equipe && S.equipe.periodo) || 'MES', p = periodoDe(k);
    S.equipe = { periodo: k, carregando: true, dados: S.equipe && S.equipe.dados, parados: S.equipe && S.equipe.parados };
    render();
    // parados por vendedor: a mesma regra do painel (lista dos parados, em qualquer prazo)
    return Promise.all([
      rpc('prospeccao_resumo_equipe', { p_ini: p.ini, p_fim: p.fim }),
      rpc('prospeccao_painel', { p_tipo: null, p_faixa: 'TODAS', p_loja: null, p_banco: null, p_vendedor: null, p_limite: 5000, p_deslocamento: 0, p_abrir: false,
                                 p_busca: null, p_ocultar_novo: false, p_departamento: S.filtros.departamento || 'PADRAO', p_andamento: 'PARADOS' })
    ]).then(function (res) {
      if (!S.equipe || S.equipe.periodo !== k) return;
      var par = {}; ((res[1] && res[1].lista) || []).forEach(function (r) { var id = r.vendedor_id || '_'; par[id] = (par[id] || 0) + 1; });
      S.equipe = { periodo: k, dados: res[0], parados: par };
      if (S.dados && !S.numeros) S.numeros = {};
      render();
    }).catch(function (e) { if (S.equipe) { S.equipe.carregando = false; S.equipe.erro = (e && e.message) || 'Não foi possível carregar a equipe.'; render(); } });
  }
  function equipeHtml() {
    var E = S.equipe || {}, d = E.dados, per = [['MES', 'Este mês'], ['MES_PASSADO', 'Mês passado'], ['90', 'Últimos 90 dias'], ['365', 'Últimos 12 meses']];
    var h = '<section class="pspEquipe"><div class="pspEquipeTopo"><label class="pspTermina"><span>Período</span><select data-campo="equipePeriodo">' +
      per.map(function (p) { return '<option value="' + p[0] + '"' + (E.periodo === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select></label>' +
      (d && d.periodo ? '<span class="pspNota">De ' + dt(d.periodo.ini) + ' a ' + dt(d.periodo.fim) + (E.carregando ? ' · atualizando…' : '') + '</span>' : '') + '</div>';
    if (E.erro) return h + '<div class="modErrorState">' + esc(E.erro) + '</div></section>';
    if (!d) return h + '<div class="modLoadingState">Carregando…</div></section>';
    var col = [['contatados', 'Contatados'], ['em_negociacao', 'Em negociação'], ['vendidos', 'Vendidos'], ['vendidos_nao_confirmados', 'Vendido sem confirmação'], ['sem_interesse', 'Sem interesse'], ['parados', 'Parados']];
    var lin = (d.por_vendedor || []).map(function (x) { var y = Object.assign({}, x); y.parados = (E.parados || {})[x.vendedor_id] || 0; return y; })
      .sort(function (a, b) { return nomeP(a.vendedor).localeCompare(nomeP(b.vendedor), 'pt-BR'); });
    var tot = {}; col.forEach(function (c) { tot[c[0]] = lin.reduce(function (s, x) { return s + Number(x[c[0]] || 0); }, 0); });
    h += '<div class="pspEq" role="table" aria-label="Equipe por vendedor"><div class="pspEqLinha pspEqCab" role="row"><span role="columnheader">Vendedor</span>' +
      col.map(function (c) { return '<span role="columnheader">' + c[1] + '</span>'; }).join('') + '</div>';
    h += lin.map(function (x) {
      return '<button type="button" class="pspEqLinha" role="row" data-acao="ver-vendedor" data-v="' + esc(x.vendedor_id) + '" title="Ver os clientes de ' + esc(nomeP(x.vendedor)) + '">' +
        '<span class="pspEqNome" role="cell">' + esc(nomeP(x.vendedor)) + '<span class="pspEqVer">ver clientes ' + NX_ICONE('seta-direita') + '</span></span>' +
        col.map(function (c) { var n = Number(x[c[0]] || 0); return '<span role="cell" data-rot="' + c[1] + '" class="' + (n ? '' : 'isZero') + (c[0] === 'parados' && n ? ' is-atn' : '') + '">' + num(n) + '</span>'; }).join('') + '</button>';
    }).join('');
    h += '<div class="pspEqLinha pspEqTotal" role="row"><span class="pspEqNome" role="cell">Total</span>' + col.map(function (c) { return '<span role="cell" data-rot="' + c[1] + '">' + num(tot[c[0]]) + '</span>'; }).join('') + '</div></div>';
    if (Number(d.vendidos_vendedor_nao_identificado)) h += '<p class="pspEqNI"><b>' + plural(d.vendidos_vendedor_nao_identificado, 'venda confirmada', 'vendas confirmadas') + ' com vendedor não identificado</b> no período: não ' + (Number(d.vendidos_vendedor_nao_identificado) === 1 ? 'conta' : 'contam') + ' para nenhum vendedor.</p>';
    h += '<p class="pspNota pspEqNota">Contatados e Sem interesse: mudanças feitas no período. Vendidos: confirmados pela base, pela data do contrato novo. Em negociação, Vendido sem confirmação e Parados: situação de hoje. Toque no vendedor para ver os clientes dele.</p>';
    return h + '</section>';
  }

  // ---------------------------------------------------------------- seleção (Gerente/Analista/Master)
  function barraSelHtml() {
    var ops = Object.keys(S.sel).filter(function (k) { return S.sel[k]; });
    if (!gestor() || !ops.length || S.filtros.aba === 'EQUIPE') return '';
    var b = S.barra || {};
    var h = '<div class="pspBarraSel" role="region" aria-label="Ações para os selecionados"><b class="pspBarraN">' + num(ops.length) + (ops.length === 1 ? ' selecionado' : ' selecionados') + '</b>' +
      '<select data-campo="atribuirLote" aria-label="Atribuir a"' + (b.variasLojas || b.carregando ? ' disabled' : '') + '><option value="">' + (b.carregando ? 'Carregando…' : 'Atribuir a…') + '</option>' +
      (b.vendedores || []).map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(nomeP(x.nome)) + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="pspBtn' + (b.retornar ? ' isOn' : '') + '" data-acao="lote-retornar" aria-expanded="' + !!b.retornar + '">Retornar em…</button>' +
      '<button type="button" class="pspLink pspBarraLimpar" data-acao="limpar-sel">Limpar seleção</button>' +
      (b.variasLojas ? '<p class="pspBarraNota">Para atribuir, selecione contratos de uma loja só. "Retornar em…" vale para todos.</p>'
        : (b.erro ? '<p class="pspBarraNota">' + esc(b.erro) + '</p>' : ''));
    if (b.retornar) {
      var am = maisDias(1), t3 = maisDias(3), seg = proximaSegunda();
      var op = function (d, rot) { var v = isoLocal(d); return '<button type="button" class="pspOpcao" data-acao="lote-data" data-v="' + v + '"' + (b.enviando ? ' disabled' : '') + '>' + rot + '<small>' + DIAS_SEM[d.getDay()] + ' ' + dm(v) + '</small></button>'; };
      h += '<div class="pspBarraRet"><div class="pspOpcoes pspOpcoes4">' + op(am, 'Amanhã') + op(t3, 'Em 3 dias') + op(seg, 'Próxima semana') +
        '<label class="pspOpcao pspOpcaoData">Outra data<input type="date" data-campo="loteData" min="' + isoLocal(am) + '" max="' + isoLocal(maisDias(365)) + '"></label></div>' +
        (b.progresso ? '<p class="pspNota">' + esc(b.progresso) + '</p>' : '') + '</div>';
    }
    return h + '</div>';
  }
  function selecionados() { return S.lista.filter(function (r) { return S.sel[r.op_codigo]; }); }
  function atualizarBarra() {
    var sel = selecionados();
    if (!sel.length) { S.barra = null; render(); return; }
    var lojas = {}, deps = {};
    sel.forEach(function (r) { lojas[r.loja] = 1; deps[r.departamento] = 1; });
    var ret = S.barra && S.barra.retornar;
    if (Object.keys(lojas).length > 1) { S.barra = { variasLojas: true, retornar: ret }; render(); return; }
    var l = Object.keys(lojas)[0], ds = Object.keys(deps);
    S.barra = { carregando: true, retornar: ret }; render();
    Promise.all(ds.map(function (d) { return vendedoresDe(l, d); })).then(function (listas) {
      // só quem serve para TODOS os departamentos selecionados
      var conta = {}, nomes = {};
      listas.forEach(function (lst) { (lst || []).forEach(function (v) { conta[v.id] = (conta[v.id] || 0) + 1; nomes[v.id] = v.nome; }); });
      S.barra = { retornar: S.barra && S.barra.retornar, vendedores: Object.keys(conta).filter(function (id) { return conta[id] === listas.length; }).map(function (id) { return { id: id, nome: nomes[id] }; })
        .sort(function (a, b) { return nomeP(a.nome).localeCompare(nomeP(b.nome), 'pt-BR'); }) };
      render();
    }).catch(function (e) { S.barra = { erro: (e && e.message) || 'erro ao carregar', retornar: S.barra && S.barra.retornar }; render(); });
  }
  // "Retornar em…" para vários: uma chamada por contrato (a mesma função de cada linha), um de cada vez
  function loteRetornar(data) {
    var sel = selecionados().filter(function (r) { return r.pode_mudar !== false && !r.nao_contatar; }), b = S.barra; if (!b) return;
    var fora = selecionados().length - sel.length, ok = 0, erros = 0, i = 0;
    b.enviando = true;
    function prox() {
      if (i >= sel.length) {
        b.enviando = false;
        S.msg = { txt: plural(ok, 'retorno marcado', 'retornos marcados') + ' para ' + dt(data) + '.' + (erros ? ' ' + plural(erros, 'não foi', 'não foram') + ' (já estava assim ou mudou).' : '') +
                       (fora ? ' ' + plural(fora, 'ficou de fora', 'ficaram de fora') + ' (não contatar ou venda confirmada).' : ''), tom: erros ? 'atn' : 'ok' };
        S.selecionadosLimpar = true; return carregar();
      }
      var r = sel[i++]; b.progresso = 'Marcando ' + i + ' de ' + sel.length + '…'; render();
      return rpc('prospeccao_andamento_mudar', { p_op: r.op_codigo, p_situacao: 'RETORNAR', p_observacao: null, p_tentativa: false, p_retornar_em: data, p_motivo: null })
        .then(function () { ok++; }, function () { erros++; }).then(prox);
    }
    prox();
  }
  function vendedoresDe(lojaCod, dep) {
    S.cacheVend = S.cacheVend || {};
    var k = lojaCod + '|' + dep;
    if (!S.cacheVend[k]) S.cacheVend[k] = rpc('prospeccao_vendedores_atribuiveis', { p_loja: lojaCod, p_departamento: dep });
    return S.cacheVend[k];
  }
  function atribuir(ops, vendedor, confirmado) {
    return rpc('prospeccao_atribuir', { p_ops: ops, p_vendedor: vendedor || null, p_confirmar: !!confirmado }).then(function (r) {
      var rec = (r && r.recusados) || [], conf = (r && r.precisa_confirmar) || [];
      if (conf.length) {   // o cliente é de quem vendeu: tirar de um vendedor ativo só confirmando (fica registrado)
        S.confirmarTroca = { ops: conf.map(function (x) { return x.op; }), vendedor: vendedor || null, lista: conf, feitos: r.atribuidos };
        render(); var b = outletRef.querySelector('.pspModal [data-acao="cancelar-troca"]'); if (b) b.focus();
        return;
      }
      S.msg = { txt: (vendedor ? plural(r.atribuidos, 'contrato atribuído', 'contratos atribuídos') : plural(r.atribuidos, 'atribuição retirada', 'atribuições retiradas')) +
        (rec.length ? ' · ' + plural(rec.length, 'recusado', 'recusados') + ': ' + rec[0].motivo : '') + '.', tom: rec.length ? 'atn' : 'ok' };
      S.acao = null; S.selecionadosLimpar = true;
      return carregar();
    }).catch(function (e) { S.msg = { txt: (e && e.message) || 'Não foi possível atribuir.', tom: 'erro' }; if (S.acao) S.acao.enviando = false; render(); });
  }
  function confirmarTrocaHtml() {
    var m = S.confirmarTroca; if (!m) return '';
    var donos = {}; m.lista.forEach(function (x) { var k = nomeP(x.dono) || 'vendedor'; donos[k] = (donos[k] || 0) + 1; });
    var nomes = Object.keys(donos).map(function (n) { return esc(n) + (donos[n] > 1 ? ' (' + num(donos[n]) + ')' : ''); }).join(', ');
    return '<div class="pspModalFundo" data-acao="cancelar-troca"></div><div class="pspModal" role="alertdialog" aria-modal="true" aria-labelledby="pspTrocaTit">' +
      '<h3 id="pspTrocaTit">' + (m.lista.length === 1 ? 'Este cliente é de um vendedor ativo' : 'Estes clientes são de vendedores ativos') + '</h3>' +
      '<p>' + plural(m.lista.length, 'contrato é', 'contratos são') + ' de quem fez a venda: <b>' + nomes + '</b>. ' +
      (m.vendedor ? 'Trocar o vendedor tira o cliente dele.' : 'Tirar a atribuição devolve o cliente ao vendedor da venda original.') + ' A troca fica registrada.</p>' +
      (m.feitos ? '<p class="pspNota">' + plural(m.feitos, 'outro contrato já foi atribuído', 'outros contratos já foram atribuídos') + '.</p>' : '') +
      '<div class="pspModalAcoes"><button type="button" class="modBtn modBtnSecondary" data-acao="cancelar-troca">Cancelar</button>' +
      '<button type="button" class="modBtn modBtnPrimary" data-acao="confirmar-troca">' + (m.lista.length === 1 ? 'Sim, trocar' : 'Sim, trocar os ' + num(m.lista.length)) + '</button></div></div>';
  }
  // "Dividir entre a equipe" (dentro do número "A distribuir")
  function dividirHtml() {
    var m = S.dividir; if (!m) return '';
    var sem = Number(S.numeros && S.numeros.DISTRIBUIR) || 0;
    var marcados = (m.vendedores || []).filter(function (v) { return m.marcados[v.id]; }).length;
    var h = '<div class="pspModalFundo" data-acao="fechar-dividir"></div><div class="pspModal" role="dialog" aria-modal="true" aria-labelledby="pspDivTit">' +
      '<h3 id="pspDivTit">Dividir entre a equipe</h3>' +
      '<p class="pspNota">' + plural(sem, 'contrato a distribuir', 'contratos a distribuir') + ' (sem vendedor ou com vendedor que saiu) no prazo e nos filtros atuais. Cada um só vai para vendedor ativo da mesma loja e departamento; clientes marcados "não contatar" ficam de fora.</p>';
    if (m.carregando) h += '<div class="modLoadingState">Carregando vendedores…</div>';
    else if (m.erro) h += '<div class="modErrorState">' + esc(m.erro) + '</div>';
    else {
      var porLoja = {};
      (m.vendedores || []).forEach(function (v) { (porLoja[v.loja] = porLoja[v.loja] || []).push(v); });
      Object.keys(porLoja).sort().forEach(function (l) {
        h += '<fieldset class="pspDivLoja"><legend>' + esc(loja(l)) + '</legend>' + porLoja[l].map(function (v) {
          return '<label class="pspCheck"><input type="checkbox" data-acao="div-vend" data-id="' + esc(v.id) + '"' + (m.marcados[v.id] ? ' checked' : '') + '> ' + esc(nomeP(v.nome)) + '</label>';
        }).join('') + '</fieldset>';
      });
      h += '<p class="pspDivConta">' + (marcados ? 'Cerca de <b>' + num(Math.ceil(sem / marcados)) + '</b> para cada um dos ' + num(marcados) + ' vendedores.' : 'Escolha os vendedores que vão receber.') + '</p>';
    }
    if (m.resultado) h += '<div class="pspOk" role="status">' + esc(m.resultado) + '</div>';
    h += '<div class="pspModalAcoes"><button type="button" class="modBtn modBtnSecondary" data-acao="fechar-dividir">' + (m.resultado ? 'Fechar' : 'Cancelar') + '</button>' +
      (m.resultado ? '' : '<button type="button" class="modBtn modBtnPrimary" data-acao="confirmar-dividir"' + (marcados && !m.enviando ? '' : ' disabled') + '>' + (m.enviando ? 'Dividindo…' : 'Dividir') + '</button>') + '</div></div>';
    return h;
  }
  function abrirDividir() {
    var lojasAlvo = S.filtros.loja ? [S.filtros.loja] : ((S.dados.filtros && S.dados.filtros.lojas) || []);
    S.dividir = { carregando: true, marcados: {} }; render();
    var pedidos = [];
    var depsAlvo = S.filtros.departamento ? [S.filtros.departamento] : ['NOVOS', 'SEMINOVOS'];
    lojasAlvo.forEach(function (l) { depsAlvo.forEach(function (d) { pedidos.push(vendedoresDe(l, d).then(function (lst) { return (lst || []).map(function (v) { return { id: v.id, nome: v.nome, loja: l }; }); })); }); });
    Promise.all(pedidos).then(function (ls) {
      var vistos = {}, lista = [];
      ls.forEach(function (x) { x.forEach(function (v) { if (!vistos[v.id]) { vistos[v.id] = 1; lista.push(v); } }); });
      lista.sort(function (a, b) { return a.nome.localeCompare(b.nome); });
      S.dividir = { vendedores: lista, marcados: {} }; render();
      var p = outletRef.querySelector('.pspModal input'); if (p) p.focus();
    }).catch(function (e) { S.dividir = { erro: (e && e.message) || 'Não foi possível carregar os vendedores.', marcados: {} }; render(); });
  }
  // a função de dividir recebe UM prazo: com "Todos os prazos", divide prazo a prazo (os 5 da tela), na ordem
  function confirmarDividir() {
    var m = S.dividir, ids = Object.keys(m.marcados).filter(function (k) { return m.marcados[k]; }), f = S.filtros;
    var fx = f.faixa && f.faixa !== 'PADRAO' ? [f.faixa] : FAIXAS.map(function (x) { return x.v; });
    var tot = { atribuidos: 0, por: {}, semApto: 0, naoContatar: 0 };
    m.enviando = true; render();
    fx.reduce(function (p, faixa) {
      return p.then(function () {
        return rpc('prospeccao_dividir', { p_tipo: null, p_faixa: faixa, p_loja: f.loja || null, p_banco: null, p_busca: f.busca || null, p_ocultar_novo: !!f.ocultarNovo, p_vendedores: ids, p_departamento: f.departamento || null })
          .then(function (r) {
            tot.atribuidos += Number(r.atribuidos || 0);
            Object.keys(r.por_vendedor || {}).forEach(function (id) { tot.por[id] = (tot.por[id] || 0) + Number(r.por_vendedor[id]); });
            tot.semApto += Number(r.sem_vendedor_apto_na_loja || 0); tot.naoContatar += Number(r.nao_contatar_fora || 0);
          });
      });
    }, Promise.resolve()).then(function () {
      m.enviando = false;
      var nomes = {}; (m.vendedores || []).forEach(function (v) { nomes[v.id] = nomeP(v.nome); });
      var partes = Object.keys(tot.por).map(function (id) { return num(tot.por[id]) + ' para ' + (nomes[id] || 'vendedor'); });
      var fora = [];
      if (tot.semApto) fora.push(num(tot.semApto) + ' sem vendedor escolhido da mesma loja e departamento');
      if (tot.naoContatar) fora.push(plural(tot.naoContatar, 'marcado "não contatar"', 'marcados "não contatar"'));
      m.resultado = (tot.atribuidos ? plural(tot.atribuidos, 'contrato atribuído', 'contratos atribuídos') + ': ' + partes.join(', ') + '.' : 'Nenhum contrato atribuído.') +
        (fora.length ? ' Ficaram de fora: ' + fora.join('; ') + '.' : ' Nenhum ficou de fora.');
      render(); carregar();
    }).catch(function (e) { m.enviando = false; m.erro = (e && e.message) || 'Não foi possível dividir.'; render(); carregar(); });
  }
  function exportar() {
    var H = window.NX_XLSX_EXPORT_HELPER, f = S.filtros;
    S.menuTopo = false;
    if (!H) { S.msg = { txt: 'Exportação indisponível nesta página.', tom: 'erro' }; render(); return; }
    S.exportando = true; render();
    rpc('prospeccao_exportar', { p_tipo: null, p_faixa: f.faixa || 'PADRAO', p_loja: f.loja || null, p_banco: null, p_vendedor: vendedorDe(), p_departamento: f.departamento || null,
                                 p_andamento: f.aba === 'EQUIPE' ? 'ABERTOS' : andamentoDe() }).then(function (d) {
      var lst = ((d && d.lista) || []);
      if (f.foco === 'HOJE' && f.aba === 'FAZER') lst = lst.filter(function (r) { return r.retorno_vencido; });
      var linhas = lst.map(function (r) {
        return [r.cliente || '', loja(r.loja), TIPO_LABEL[r.tipo] || r.tipo, r.banco || '', Number(r.parcelas) || 0, Number(r.valor_parcela) || 0,
                H.excelDateValue(r.data_contrato) || '', H.excelDateValue(r.data_fim) || '', r.balao_valor != null ? Number(r.balao_valor) : '',
                nomeP(r.vendedor) || 'Sem vendedor', r.vendedor_origem === 'ATRIBUICAO' ? 'Atribuído' : (r.vendedor_origem === 'VENDA' ? (r.vendedor_saiu ? 'Venda original · vendedor saiu' : 'Venda original') : ''),
                nomeP(r.vendedor_original) || '',
                r.pj ? 'Sim' : '', r.ja_fez_novo ? 'Sim' : '', r.nao_contatar ? 'Sim' : '',
                // andamento (as observações NUNCA saem na exportação)
                r.nao_contatar ? 'Não contatar' : (SIT[r.situacao] || 'A contatar'), Number(r.tentativas) || 0,
                r.ultima_tentativa_em ? H.excelDateValue(isoLocal(new Date(r.ultima_tentativa_em))) || '' : '',
                r.situacao === 'RETORNAR' && r.retornar_em ? H.excelDateValue(r.retornar_em) || '' : '',
                r.situacao === 'VENDIDO' ? (r.vendido_confirmado ? 'Confirmado pela base' : 'Aguardando a base') : '',
                r.vendido_confirmado ? (nomeP(r.vendido_por) || 'Não identificado') : '',
                r.parado ? 'Sim' : ''];
      });
      var cab = ['Cliente', 'Loja', 'Tipo', 'Banco', 'Parcelas', 'Parcela', 'Contrato', 'Termina', 'Parcela final', 'Vendedor', 'Origem do vendedor', 'Vendedor da venda original', 'PJ', 'Já fez novo contrato', 'Não contatar',
                 'Situação', 'Tentativas', 'Última tentativa', 'Retornar em', 'Venda', 'Quem vendeu', 'Parado'];
      H.downloadWorkbook(cab, linhas, 'Prospecção', 'Prospeccao_' + H.excelFileStamp() + '.xlsx', { moneyCols: ['Parcela', 'Parcela final'], dateCols: ['Contrato', 'Termina', 'Última tentativa', 'Retornar em'] });
      S.exportando = false; render();
    }).catch(function (e) { S.exportando = false; S.msg = { txt: (e && e.message) || 'Não foi possível exportar.', tom: 'erro' }; render(); });
  }

  // ---------------------------------------------------------------- desenho
  function msgHtml() {
    if (!S.msg) return '';
    var m = typeof S.msg === 'string' ? { txt: S.msg, tom: '' } : S.msg;
    return '<div class="pspMsg' + (m.tom ? ' is-' + m.tom : '') + '" role="status"><span>' + esc(m.txt) + '</span><button type="button" class="pspIcone" data-acao="fechar-msg" aria-label="Fechar aviso">' + NX_ICONE('fechar') + '</button></div>';
  }
  function render() {
    if (!outletRef) return;
    var rolagem = { y: window.scrollY };
    var detCorpo = outletRef.querySelector('.pspDetCorpo'); if (detCorpo) rolagem.det = detCorpo.scrollTop;
    var h = '<div class="pspPagina' + (S.dados ? (gestor() ? ' isGestor' : ' isVendedor') : '') + (S.aberto ? ' comDetalhe' : '') + '">';
    if (S.erro && !S.dados) h += topoHtml() + '<div class="modErrorState">' + esc(S.erro) + ' <button type="button" class="modBtn modBtnSecondary" data-acao="recarregar">Tentar novamente</button></div>';
    else if (!S.dados) h += topoHtml() + '<div class="modLoadingState">Carregando…</div>';
    else {
      h += topoHtml() + numerosHtml() + abasHtml();
      if (S.filtros.aba === 'EQUIPE') h += msgHtml() + equipeHtml();
      else h += buscaHtml() + recorteHtml() + msgHtml() + (S.carregando ? '<div class="pspAtualizando" role="status">Atualizando…</div>' : '') + listaHtml();
    }
    h += '</div>' + detalheHtml() + barraSelHtml() + dividirHtml() + confirmarTrocaHtml();
    var foco = document.activeElement, focoBusca = foco && foco.classList && foco.classList.contains('pspBusca'), pos = focoBusca ? foco.selectionStart : null;
    var focoObs = foco && foco.getAttribute && foco.getAttribute('data-campo') === 'obs', posObs = focoObs ? foco.selectionStart : null;
    outletRef.innerHTML = h;
    if (focoBusca) { var b = outletRef.querySelector('.pspBusca'); if (b) { b.focus(); try { b.setSelectionRange(pos, pos); } catch (e) { /* */ } } }
    if (focoObs) { var t = outletRef.querySelector('textarea[data-campo="obs"]'); if (t) { t.focus({ preventScroll: true }); try { t.setSelectionRange(posObs, posObs); } catch (e) { /* */ } } }
    if (rolagem.det != null) { var dc = outletRef.querySelector('.pspDetCorpo'); if (dc) dc.scrollTop = rolagem.det; }
    document.body.classList.toggle('pspTravaRolagem', !!(S.aberto && window.innerWidth <= 760) || !!(S.filtrosAbertos && window.innerWidth <= 760));
  }

  // ---------------------------------------------------------------- eventos
  function contrato(op) {
    for (var i = 0; i < S.lista.length; i++) if (S.lista[i].op_codigo === op) return S.lista[i];
    return S.ultimos && S.ultimos[op] || null;
  }
  function lembrar() { S.ultimos = S.ultimos || {}; S.lista.forEach(function (r) { S.ultimos[r.op_codigo] = r; }); }
  function onClick(e) {
    var alvo = e.target.closest('[data-acao]'); if (!alvo || !outletRef.contains(alvo)) return;
    var a = alvo.getAttribute('data-acao'), op = alvo.getAttribute('data-op') || (S.acao && S.acao.op), v = alvo.getAttribute('data-v');
    lembrar();
    if (a === 'abrir') { abrir(op); return; }
    if (a === 'fechar-det') { fecharDetalhe(); return; }
    if (a === 'sel') { e.stopPropagation(); S.sel[op] = alvo.checked; atualizarBarra(); return; }
    if (a === 'sel-todos') { var marcar = alvo.checked; S.lista.forEach(function (r) { S.sel[r.op_codigo] = marcar; }); atualizarBarra(); return; }
    // topo
    if (a === 'numero') {
      if (v === 'AGENDADOS') { mudarFiltro(function (f) { f.aba = 'AGENDADOS'; f.foco = null; }); return; }
      var igual = S.filtros.aba === 'FAZER' && (S.filtros.foco || '') === v;
      mudarFiltro(function (f) { f.aba = 'FAZER'; f.foco = igual ? null : (v || null); }); return;
    }
    if (a === 'aba') {
      if (v === S.filtros.aba) return;
      S.filtros.aba = v; S.filtros.foco = null; S.sel = {}; S.barra = null; S.acao = null; S.menu = null; S.aberto = null;
      if (v === 'EQUIPE') { carregarEquipe(); return; }
      carregar(); return;
    }
    if (a === 'menu-topo') { S.menuTopo = !S.menuTopo; render(); return; }
    if (a === 'exportar') { exportar(); return; }
    if (a === 'filtros') { S.filtrosAbertos = !S.filtrosAbertos; render(); return; }
    if (a === 'fechar-filtros') { S.filtrosAbertos = false; render(); return; }
    if (a === 'limpar-vendedor') { mudarFiltro(function (f) { f.vendedor = ''; }); return; }
    if (a === 'limpar-filtros') { mudarFiltro(function (f) { f.loja = ''; f.vendedor = ''; f.ocultarNovo = false; f.departamento = (S.dados && S.dados.departamento_padrao) || f.departamento; }); return; }
    if (a === 'dep') {
      if (v === S.filtros.departamento) return;
      mudarFiltro(function (f) { f.departamento = v; if (f.vendedor && ['SEM_VENDEDOR', 'VENDEDOR_SAIU'].indexOf(f.vendedor) < 0) f.vendedor = ''; }); return;
    }
    // linha: ações
    if (a === 'menu') { S.menu = S.menu === op ? null : op; render(); var m1 = outletRef.querySelector('.pspMenu [role=menuitem]'); if (m1) try { m1.focus({ preventScroll: true }); } catch (x) { /* */ } return; }
    if (a === 'fechar-menu') { S.menu = null; render(); return; }
    if (a === 'liguei') { iniciarAcao(op, 'LIGUEI'); return; }
    if (a === 'retornar') { iniciarAcao(op, 'RETORNAR'); return; }
    if (a === 'sem-contato') { iniciarAcao(op, 'SEM_CONTATO'); return; }
    if (a === 'trocar') { iniciarAcao(op, 'TROCAR'); return; }
    if (a === 'cancelar-acao') { S.acao = null; render(); return; }
    if (a === 'voltar-passo') { if (S.acao) { S.acao.passo = S.acao.passo === 'DATA' && S.acao.tipo === 'LIGUEI' ? 'SIM' : ''; S.acao.outra = false; S.acao.erro = null; } render(); return; }
    if (a === 'falou') {
      var r1 = contrato(op); if (!r1 || !S.acao) return;
      if (v === '1') { S.acao.passo = 'SIM'; S.acao.erro = null; render(); return; }
      salvarAcao(corpoTentativa(r1, S.acao.obs)); return;
    }
    if (a === 'resultado') {
      if (!S.acao) return;
      if (v === 'RETORNAR') { S.acao.passo = 'DATA'; S.acao.erro = null; render(); return; }
      salvarAcao({ p_op: op, p_situacao: v, p_observacao: S.acao.obs || null, p_tentativa: true, p_retornar_em: null, p_motivo: null }); return;
    }
    if (a === 'data-rapida' || a === 'salvar-data') {
      if (!S.acao) return;
      var data = a === 'salvar-data' ? S.acao.data : v;
      if (!data) { S.acao.erro = 'Escolha a data do retorno.'; render(); return; }
      salvarAcao({ p_op: op, p_situacao: 'RETORNAR', p_observacao: S.acao.obs || null, p_tentativa: S.acao.tipo === 'LIGUEI', p_retornar_em: data, p_motivo: null }); return;
    }
    if (a === 'outra-data') { if (S.acao) { S.acao.outra = true; render(); var di = outletRef.querySelector('input[data-campo="data"]'); if (di) di.focus(); } return; }
    if (a === 'motivo') {
      if (!S.acao) return;
      salvarAcao({ p_op: op, p_situacao: 'SEM_CONTATO', p_observacao: S.acao.obs || null, p_tentativa: false, p_retornar_em: null, p_motivo: v }); return;
    }
    if (a === 'confirmar-trocar') {
      if (!S.acao || !S.acao.vend) { if (S.acao) { S.acao.erro = 'Escolha o vendedor.'; render(); } return; }
      S.acao.enviando = true; render(); atribuir([op], S.acao.vend); return;
    }
    if (a === 'tirar-um') { atribuir([op], null); return; }
    if (a === 'nao-contatar') {
      S.menu = null;
      rpc('prospeccao_nao_contatar', { p_op: op, p_ativo: v === '1', p_motivo: null }).then(function () {
        S.msg = { txt: v === '1' ? 'Marcado para não contatar.' : 'Voltou para a lista de contato.', tom: 'ok' }; delete S.det[op]; if (S.aberto === op) carregarDetalhe(op); return carregar();
      }).catch(function (er) { S.msg = { txt: (er && er.message) || 'Não foi possível marcar.', tom: 'erro' }; render(); });
      return;
    }
    if (a === 'revelar') {
      rpc('prospeccao_revelar_documento', { p_op: op }).then(function (r) { if (S.det[op]) S.det[op].revelado = (r && r.documento) || (r && r.mensagem) || '—'; render(); })
        .catch(function (er) { S.msg = { txt: (er && er.message) || 'Não foi possível revelar.', tom: 'erro' }; render(); });
      return;
    }
    // equipe
    if (a === 'ver-vendedor') { S.filtros.vendedor = v; S.filtros.aba = 'FAZER'; S.filtros.foco = null; S.filtros.loja = ''; carregar(); window.scrollTo(0, 0); return; }
    // seleção em lote
    if (a === 'limpar-sel') { S.sel = {}; S.barra = null; render(); return; }
    if (a === 'lote-retornar') { if (S.barra) S.barra.retornar = !S.barra.retornar; render(); return; }
    if (a === 'lote-data') { loteRetornar(v); return; }
    // dividir / trocar (modais)
    if (a === 'dividir') { abrirDividir(); return; }
    if (a === 'cancelar-troca') { var feitos = S.confirmarTroca && S.confirmarTroca.feitos; S.confirmarTroca = null; if (S.acao) S.acao.enviando = false; if (feitos) carregar(); else render(); return; }
    if (a === 'confirmar-troca') { var t = S.confirmarTroca; S.confirmarTroca = null; atribuir(t.ops, t.vendedor, true); return; }
    if (a === 'fechar-dividir') { S.dividir = null; render(); return; }
    if (a === 'div-vend') { S.dividir.marcados[alvo.getAttribute('data-id')] = alvo.checked; render(); return; }
    if (a === 'confirmar-dividir') { confirmarDividir(); return; }
    if (a === 'mais') { carregarMais(); return; }
    if (a === 'recarregar') { carregar(); return; }
    if (a === 'fechar-msg') { S.msg = null; render(); return; }
  }
  function onChange(e) {
    var c = e.target.getAttribute('data-campo'); if (!c) return;
    if (c === 'loja' || c === 'vendedor') { var val = e.target.value; mudarFiltro(function (f) { f[c] = val; }); }
    else if (c === 'faixa') { var fx = e.target.value; mudarFiltro(function (f) { f.faixa = fx; }); }
    else if (c === 'ocultarNovo') { var on = e.target.checked; mudarFiltro(function (f) { f.ocultarNovo = on; }); }
    else if (c === 'equipePeriodo') { S.equipe.periodo = e.target.value; carregarEquipe(); }
    else if (c === 'data') { if (S.acao) { S.acao.data = e.target.value; S.acao.erro = null; } }
    else if (c === 'trocarVend') { if (S.acao) { S.acao.vend = e.target.value; S.acao.erro = null; } }
    else if (c === 'atribuirLote') {
      var vend = e.target.value; if (!vend) return;
      atribuir(selecionados().map(function (r) { return r.op_codigo; }), vend);
    }
    else if (c === 'loteData') { if (e.target.value) loteRetornar(e.target.value); }
  }
  function onInput(e) {
    var campo = e.target.getAttribute('data-campo');
    if (campo === 'obs') {   // sem redesenhar (não perde o cursor): só o contador
      if (S.acao) S.acao.obs = e.target.value;
      Array.prototype.forEach.call(outletRef.querySelectorAll('.pspObsConta'), function (x) { x.textContent = e.target.value.length + '/200'; });
      return;
    }
    if (campo !== 'busca') return;
    S.filtros.busca = e.target.value;
    clearTimeout(buscaTimer); buscaTimer = setTimeout(function () { S.sel = {}; S.barra = null; carregar(); }, 350);   // a busca vai ao banco
  }
  function onKey(e) {
    if (!outletRef || !document.body.contains(outletRef) || e.key !== 'Escape') return;
    if (S.confirmarTroca) { S.confirmarTroca = null; render(); return; }
    if (S.dividir) { S.dividir = null; render(); return; }
    if (S.menu || S.menuTopo) { S.menu = null; S.menuTopo = false; render(); return; }
    if (S.acao) { S.acao = null; render(); return; }
    if (S.filtrosAbertos) { S.filtrosAbertos = false; render(); return; }
    if (S.aberto) { fecharDetalhe(); return; }
  }

  // 24/11/2026 (Luis): quem entra (além do Master) é decidido no banco (configuracoes.prospeccao_perfis_liberados).
  // Uma consulta por login; recusa, erro ou rede fora = fechado. Liberar/bloquear vale para quem recarregar a página.
  var acessoPsp = { chave: null, liberado: false };
  function liberadoPeloBanco(ctx) {
    var chave = ctx ? String(ctx.authUserId || ctx.userId || '') : '';
    if (!chave) return false;
    if (acessoPsp.chave !== chave) {
      acessoPsp = { chave: chave, liberado: false };
      rpc('prospeccao_acesso', {}).then(function (r) {
        if (acessoPsp.chave !== chave || !r || r.liberado !== true) return;
        acessoPsp.liberado = true;
        try { window.dispatchEvent(new CustomEvent('nx:acesso-ia')); } catch (e) { /* a tela inicial atualiza na próxima navegação */ }
      }, function () {});
    }
    return acessoPsp.liberado;
  }
  window.NX_SEPARATE_AUTHORITY = window.NX_SEPARATE_AUTHORITY || {};
  window.NX_SEPARATE_AUTHORITY.prospeccao = liberadoPeloBanco;

  window.NX_PROSPECCAO_PAGE = {
    getState: function () { return S; },
    render: function (outlet) {
      if (outletRef && outletRef !== outlet) { outletRef.removeEventListener('click', onClick); outletRef.removeEventListener('change', onChange); outletRef.removeEventListener('input', onInput); }
      if (outletRef !== outlet) { outlet.addEventListener('click', onClick); outlet.addEventListener('change', onChange); outlet.addEventListener('input', onInput); }
      if (!outletRef) document.addEventListener('keydown', onKey);
      outletRef = outlet;
      document.body.classList.remove('pspTravaRolagem');
      S = { filtros: { faixa: 'PADRAO', departamento: '', loja: '', vendedor: '', busca: '', ocultarNovo: false, aba: 'FAZER', foco: null },
            dados: null, lista: [], erro: null, msg: null, carregando: false, carregandoMais: false, exportando: false,
            aberto: null, det: {}, sel: {}, barra: null, dividir: null, abriuTela: false, cacheVend: {},
            acao: null, menu: null, menuTopo: false, filtrosAbertos: false, numeros: null, equipe: null, ultimos: {} };
      return carregar();
    }
  };
})();
