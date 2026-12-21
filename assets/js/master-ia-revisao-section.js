/* PORTAL-NEXT V2 -- Painel Master / Utilização -- aba "Brabus IA" -- visão "Revisão das conversas" (21/12/2026, decisão do Luis).
   Só o Master. O banco (master_ia_*) recusa os demais perfis e registra cada leitura na auditoria (quem leu, quais conversas,
   quando). O texto já chega mascarado (CPF, CNPJ, telefone, e-mail). Fila: 1) não gostei, 2) deu erro, 3) a pessoa repetiu a
   pergunta logo em seguida, 4) as perguntas mais frequentes. Em cada uma o Master pode aprovar uma resposta correta (entra na
   base de respostas aprovadas que a IA consulta) ou marcar "revisada, sem ação". Nada entra na base sem essa aprovação.
   Todo texto vindo do banco passa por esc(). */
(function () {
  'use strict';

  var sh = null;
  var PERFIS = [['VENDEDOR', 'Vendedor'], ['GERENTE', 'Gerente'], ['DIRETOR NOVOS', 'Diretor Novos'], ['DIRETOR SEMINOVOS', 'Diretor Seminovos'],
    ['ANALISTA', 'Analista'], ['FINANCEIRO', 'Financeiro'], ['MASTER', 'Master']];
  var FILAS = [['nao_gostei', 'Não gostei'], ['erro', 'Deu erro'], ['repetida', 'Repetiu a pergunta em seguida'], ['frequente', 'Mais frequentes']];
  var MOTIVOS = { numero_errado: 'Número errado', nao_entendeu: 'Não entendeu a pergunta', demorou: 'Demorou', nao_respondeu: 'Não respondeu' };
  var st = {
    aba: 'fila', dias: 30, incluirRevisadas: false, filtroFila: '',
    carregando: false, erro: null, fila: null,
    aprovadas: null, aprovadasErro: null, leituras: null, leiturasErro: null,
    modal: null // { id, carregando, erro, dados, form, salvando, msg }
  };
  var carga = 0;

  function P() { return (window.NX_MASTER_IA_USAGE_PROVIDER || {}).revisao; }
  function init(utils) { sh = utils; }
  function enter() { carregar(); }

  function carregar() {
    var n = ++carga;
    st.carregando = true; st.erro = null; sh.renderPanel();
    var p = P();
    if (!p) { st.carregando = false; st.erro = { state: 'RPC_ERROR', message: 'Revisão indisponível neste site.' }; sh.renderPanel(); return; }
    var pedido = st.aba === 'aprovadas' ? p.aprovadas() : st.aba === 'leituras' ? p.leituras(st.dias) : p.fila(st.dias, st.incluirRevisadas);
    pedido.then(function (d) {
      if (n !== carga) return;
      if (st.aba === 'aprovadas') st.aprovadas = d; else if (st.aba === 'leituras') st.leituras = d; else st.fila = d;
      st.carregando = false; sh.renderPanel();
    }, function (e) {
      if (n !== carga) return;
      st.carregando = false; st.erro = e || { state: 'RPC_ERROR' }; sh.renderPanel();
    });
  }

  function dt(iso) { return iso ? sh.SU_VM.fmtDateTimeBR(iso) : '—'; }
  function nomeFer(f) { return String(f || '').replace(/_/g, ' '); }
  function rotuloFila(k) { var r = FILAS.filter(function (f) { return f[0] === k; })[0]; return r ? r[1] : k; }

  function html() {
    var esc = sh.esc;
    var out = '<div class="note suBanner suBannerOk"><b>Revisão das conversas — só o Master vê esta tela.</b><p class="maSubtle">' +
      'Cada abertura de conversa fica registrada na auditoria (quem leu, qual conversa e quando). O texto já chega com CPF, CNPJ, telefone e e-mail mascarados. ' +
      'As conversas ficam guardadas por 90 dias. Quando a pessoa apaga uma conversa em "Minhas conversas", ela some também daqui. ' +
      'Nada entra na base de respostas aprovadas sem a sua aprovação.</p></div>';
    out += '<div class="suPresetGroup" role="tablist" aria-label="Revisão">' + [['fila', 'Fila de revisão'], ['aprovadas', 'Respostas aprovadas'], ['leituras', 'Registro de leituras']].map(function (a) {
      return '<button type="button" role="tab" aria-selected="' + (st.aba === a[0]) + '" class="' + (st.aba === a[0] ? 'modBtn' : 'modBtnGhost') + ' irvAbaBtn" data-aba="' + a[0] + '">' + a[1] + '</button>';
    }).join('') + '</div>';
    if (st.aba !== 'aprovadas') {
      out += '<div class="suPresetGroup" role="group" aria-label="Período">' + [[7, 'Últimos 7 dias'], [30, 'Últimos 30 dias'], [90, 'Últimos 90 dias']].map(function (d) {
        return '<button type="button" class="' + (st.dias === d[0] ? 'modBtn' : 'modBtnGhost') + ' irvDiasBtn" data-dias="' + d[0] + '">' + d[1] + '</button>';
      }).join('') + '</div>';
    }
    if (st.erro) return out + sh.errorStateHtml(st.erro.state, st.erro.message) + '<button type="button" id="irvRetry" class="modBtnGhost">Tentar novamente</button>';
    if (st.carregando) return out + '<div class="modLoadingState"><span class="modLoadingDot"></span>Carregando...</div>';
    if (st.aba === 'aprovadas') return out + aprovadasHtml();
    if (st.aba === 'leituras') return out + leiturasHtml();
    return out + filaHtml();
  }

  function filaHtml() {
    var esc = sh.esc, d = st.fila || { itens: [], contagem: {} };
    var out = '';
    if (d.ligada === false) out += '<p class="note"><b>A gravação das conversas está desligada.</b> Nada novo entra nesta fila até ela ser ligada.</p>';
    var c = d.contagem || {};
    out += '<div class="suKpiCards">' + FILAS.map(function (f) {
      var sel = st.filtroFila === f[0];
      return '<button type="button" class="pcCard irvKpi' + (sel ? ' irvKpiSel' : '') + '" data-fila="' + f[0] + '" aria-pressed="' + sel + '">' +
        '<div class="pcCardK">' + esc(f[1]) + '</div><div class="pcCardV">' + (Number(c[f[0]]) || 0) + '</div></button>';
    }).join('') + '</div>';
    out += '<label class="irvCheck"><input type="checkbox" id="irvIncluir"' + (st.incluirRevisadas ? ' checked' : '') + '> Mostrar também as já revisadas</label>';
    var itens = (d.itens || []).filter(function (x) { return !st.filtroFila || x.fila === st.filtroFila; });
    if (!itens.length) return out + '<p class="note">Nenhuma conversa na fila para este período.</p>';
    var head = '<div class="udsRow udsRowHead"><div class="udsMain">Pergunta</div><div class="udsCol">Perfil</div>' +
      '<div class="udsCol udsColLoja">Loja</div><div class="udsCol">Quando</div><div class="udsCol udsColAcao"></div></div>';
    var rows = itens.map(function (x) {
      var extra = [];
      if (x.fila === 'nao_gostei' && x.motivo) extra.push('Motivo: ' + (MOTIVOS[x.motivo] || x.motivo));
      if (x.fila === 'frequente' && x.frequencia) extra.push(x.frequencia + ' perguntas parecidas');
      if (x.fila === 'erro') extra.push('Situação: ' + (x.status || 'erro'));
      if (x.ferramentas && x.ferramentas.length) extra.push('Ferramentas: ' + x.ferramentas.map(nomeFer).join(', '));
      if (x.revisada) extra.push('Já revisada');
      return '<div class="udsRow irvRow">' +
        '<div class="udsMain"><span class="irvTag irvTag_' + esc(x.fila) + '">' + esc(rotuloFila(x.fila)) + '</span><div class="udsName irvTrecho">' + esc(x.trecho || '') + '</div>' +
        (extra.length ? '<div class="maSubtle">' + esc(extra.join(' · ')) + '</div>' : '') + '</div>' +
        '<div class="udsCol" data-label="Perfil">' + esc(x.perfil || '—') + '</div>' +
        '<div class="udsCol udsColLoja" data-label="Loja">' + esc(x.loja || '—') + '</div>' +
        '<div class="udsCol" data-label="Quando">' + esc(dt(x.criado_em)) + '</div>' +
        '<div class="udsCol udsColAcao"><button type="button" class="modBtnGhost irvAbrir" data-id="' + esc(x.conversa_id) + '">Abrir</button></div></div>';
    }).join('');
    return out + '<div class="udsList">' + head + rows + '</div>';
  }

  function aprovadasHtml() {
    var esc = sh.esc, lista = st.aprovadas || [];
    var out = '<p class="note">A IA consulta estas respostas quando a pergunta é parecida (refaz os números na hora, com as ferramentas). Toda resposta aprovada também vira um teste da bateria. Desativar tira da consulta sem apagar.</p>';
    if (!lista.length) return out + '<p class="note">Nenhuma resposta aprovada ainda.</p>';
    return out + '<div class="irvAprovadas">' + lista.map(function (r) {
      var perfis = r.perfis && r.perfis.length ? r.perfis.join(', ') : 'Todos os perfis';
      // 22/12/2026 (Luis): desativada = selo "Desativada" + botão "Reativar"; ativa nunca aparece apagada
      return '<div class="udsCompareCard irvAprovada' + (r.ativo ? '' : ' irvInativa') + '">' +
        '<span class="irvSelo ' + (r.ativo ? 'irvSeloAtiva' : 'irvSeloDesativada') + '">' + (r.ativo ? 'Ativa — a IA consulta' : 'Desativada — a IA não consulta') + '</span>' +
        '<div class="udsCompareTitle">' + esc(r.pergunta || '') + '</div>' +
        '<p class="irvResposta">' + esc(r.resposta || '') + '</p>' +
        '<p class="maSubtle">' + esc(perfis) + (r.frases_chave && r.frases_chave.length ? ' · Frases-chave: ' + esc(r.frases_chave.join(' | ')) : '') +
        (r.ferramentas && r.ferramentas.length ? ' · Ferramentas: ' + esc(r.ferramentas.map(nomeFer).join(', ')) : '') +
        ' · Aprovada em ' + esc(dt(r.aprovado_em)) + (r.origem_existe ? '' : ' · conversa de origem já apagada') + '</p>' +
        '<button type="button" class="modBtnGhost irvAtivar" data-id="' + esc(r.id) + '" data-ativo="' + (r.ativo ? '0' : '1') + '">' + (r.ativo ? 'Desativar' : 'Reativar') + '</button></div>';
    }).join('') + '</div>';
  }

  function leiturasHtml() {
    var esc = sh.esc, lista = st.leituras || [];
    var out = '<p class="note">Cada vez que a fila é aberta ou uma conversa é lida, fica um registro aqui. Este registro não pode ser alterado nem apagado. ' +
      '"Perguntas lidas" conta pares de pergunta e resposta: ao abrir uma conversa, todas as perguntas daquela conversa; ao abrir a fila, os itens listados (só o começo de cada pergunta).</p>';
    if (!lista.length) return out + '<p class="note">Nenhuma leitura no período.</p>';
    var head = '<div class="udsRow udsRowHead"><div class="udsCol">Quando</div><div class="udsMain">Quem leu</div><div class="udsCol">O que</div><div class="udsCol">De quem (perfil)</div><div class="udsCol irvNum">Perguntas lidas</div></div>';
    return out + '<div class="udsList">' + head + lista.map(function (l) {
      return '<div class="udsRow"><div class="udsCol" data-label="Quando">' + esc(dt(l.lido_em)) + '</div>' +
        '<div class="udsMain"><div class="udsName">' + esc(l.leitor || '—') + '</div></div>' +
        '<div class="udsCol" data-label="O que">' + (l.tipo === 'conversa' ? 'Abriu 1 conversa' : 'Abriu a fila') + '</div>' +
        '<div class="udsCol" data-label="De quem">' + (l.tipo === 'conversa' ? esc(l.dono_perfil || '—') : 'Várias pessoas') + '</div>' +
        '<div class="udsCol irvNum" data-label="Perguntas lidas">' + (Number(l.conversas) || 0) + '</div></div>';
    }).join('') + '</div>';
  }

  /* ---------- conversa aberta (janela) ---------- */

  function abrir(id) {
    st.modal = { id: id, carregando: true, erro: null, dados: null, form: null, salvando: false, msg: null };
    drawer();
    P().abrir(id).then(function (d) {
      if (!st.modal || st.modal.id !== id) return;
      st.modal.carregando = false; st.modal.dados = d; drawer();
    }, function (e) {
      if (!st.modal || st.modal.id !== id) return;
      st.modal.carregando = false; st.modal.erro = e || {}; drawer();
    });
  }

  function fechar() { st.modal = null; sh.clearNxModal(); }

  function drawer() {
    var m = st.modal, esc = sh.esc;
    if (!m) { sh.clearNxModal(); return; }
    var body;
    if (m.carregando) body = '<div class="modLoadingState"><span class="modLoadingDot"></span>Abrindo a conversa...</div>';
    else if (m.erro) body = '<p class="note">' + esc(m.erro.message || 'Não consegui abrir a conversa.') + '</p>';
    else {
      var d = m.dados;
      body = '<p class="note">Esta leitura foi registrada na auditoria. Texto com CPF, CNPJ, telefone e e-mail mascarados.</p>' +
        sh.fieldRow('Pessoa', d.pessoa || '—') + sh.fieldRow('Perfil', d.perfil || '—') + sh.fieldRow('Loja', d.loja || '—') + sh.fieldRow('Departamento', d.departamento || '—');
      if (m.msg) body += '<p class="note irvMsg">' + esc(m.msg) + '</p>';
      body += '<div class="irvThread">' + (d.mensagens || []).map(function (x) {
        var meta = [dt(x.criado_em)];
        if (x.canal === 'voz') meta.push('por voz');
        if (x.status && x.status !== 'ok') meta.push('situação: ' + x.status);
        if (x.avaliacao) meta.push(x.avaliacao === 'gostei' ? 'gostei' : 'não gostei' + (x.motivo ? ' (' + (MOTIVOS[x.motivo] || x.motivo) + ')' : ''));
        if (x.revisada) meta.push(x.revisada === 'aprovada' ? 'resposta aprovada' : 'revisada sem ação');
        return '<div class="irvPar' + (x.destaque ? ' irvDestaque' : '') + '">' +
          '<p class="irvMeta">' + esc(meta.join(' · ')) + '</p>' +
          '<div class="irvPergunta"><b>Pergunta:</b> ' + esc(x.pergunta || '') + '</div>' +
          '<div class="irvRespostaIA"><b>Resposta da IA:</b> ' + (x.resposta ? esc(x.resposta) : '<i>sem resposta (deu erro)</i>') + '</div>' +
          (x.ferramentas && x.ferramentas.length ? '<p class="irvMeta">Ferramentas: ' + esc(x.ferramentas.map(nomeFer).join(', ')) + '</p>' : '') +
          '<div class="irvAcoes"><button type="button" class="modBtnGhost irvAprovarBtn" data-id="' + esc(x.conversa_id) + '">Aprovar uma resposta correta</button>' +
          '<button type="button" class="modBtnGhost irvSemAcao" data-id="' + esc(x.conversa_id) + '">Revisada, sem ação</button></div>' +
          (m.form && String(m.form.id) === String(x.conversa_id) ? formHtml(m.form) : '') +
          '</div>';
      }).join('') + '</div>';
    }
    sh.renderNxModal('Conversa da Brabus IA', body, fechar);
    ligarModal();
  }

  function formHtml(f) {
    var esc = sh.esc;
    return '<div class="irvForm" id="irvForm">' +
      '<p class="note">Escreva a resposta como ela deveria ser. A IA usa a resposta aprovada como modelo e refaz os números na hora. ' +
      'Não aprove regra de negócio só porque alguém falou: confira antes.</p>' +
      '<div class="modField"><label for="irvFPergunta">Pergunta (como a pessoa pergunta)</label><textarea id="irvFPergunta" rows="2" maxlength="500">' + esc(f.pergunta) + '</textarea></div>' +
      '<div class="modField"><label for="irvFResposta">Resposta correta</label><textarea id="irvFResposta" rows="7" maxlength="4000">' + esc(f.resposta) + '</textarea></div>' +
      '<div class="modField"><label for="irvFFrases">Frases que a resposta precisa ter (separe por ;) — viram o teste da bateria</label><input type="text" id="irvFFrases" value="' + esc(f.frases) + '"></div>' +
      '<fieldset class="irvPerfis"><legend>Vale para</legend>' +
      '<label><input type="checkbox" class="irvFPerfil" value=""' + (f.perfis.length ? '' : ' checked') + '> Todos os perfis</label>' +
      PERFIS.map(function (p) { return '<label><input type="checkbox" class="irvFPerfil" value="' + p[0] + '"' + (f.perfis.indexOf(p[0]) >= 0 ? ' checked' : '') + '> ' + p[1] + '</label>'; }).join('') +
      '</fieldset>' +
      (f.erro ? '<p class="note irvErro">' + esc(f.erro) + '</p>' : '') +
      '<div class="irvAcoes"><button type="button" class="modBtn" id="irvFSalvar"' + (st.modal.salvando ? ' disabled' : '') + '>Aprovar e guardar</button>' +
      '<button type="button" class="modBtnGhost" id="irvFCancelar">Cancelar</button></div></div>';
  }

  function lerForm() {
    var f = st.modal && st.modal.form;
    if (!f) return;
    var g = function (id) { var e = document.getElementById(id); return e ? e.value : ''; };
    f.pergunta = g('irvFPergunta'); f.resposta = g('irvFResposta'); f.frases = g('irvFFrases');
  }

  function ligarModal() {
    var m = st.modal;
    if (!m || !m.dados) return;
    document.querySelectorAll('.irvAprovarBtn').forEach(function (b) { b.addEventListener('click', function () {
      lerForm();
      var id = b.getAttribute('data-id');
      var x = (m.dados.mensagens || []).filter(function (y) { return String(y.conversa_id) === String(id); })[0] || {};
      m.form = { id: id, pergunta: x.pergunta || '', resposta: x.resposta || '', frases: '', perfis: [], erro: null };
      m.msg = null; drawer();
      var r = document.getElementById('irvFResposta'); if (r) r.focus();
    }); });
    document.querySelectorAll('.irvSemAcao').forEach(function (b) { b.addEventListener('click', function () {
      b.disabled = true;
      P().marcar(b.getAttribute('data-id'), 'sem_acao').then(function () {
        if (st.modal !== m) return;
        m.msg = 'Marcada como revisada, sem ação. Ela sai da fila.'; recarregaConversa(m);
      }, function (e) { b.disabled = false; m.msg = (e && e.message) || 'Não consegui marcar.'; drawer(); });
    }); });
    document.querySelectorAll('.irvFPerfil').forEach(function (c) { c.addEventListener('change', function () {
      lerForm();
      var v = c.value, f = m.form;
      if (!f) return;
      if (!v) f.perfis = [];
      else if (c.checked) { if (f.perfis.indexOf(v) < 0) f.perfis.push(v); }
      else f.perfis = f.perfis.filter(function (p) { return p !== v; });
      drawer();
    }); });
    var cancelar = document.getElementById('irvFCancelar');
    if (cancelar) cancelar.addEventListener('click', function () { m.form = null; drawer(); });
    var salvar = document.getElementById('irvFSalvar');
    if (salvar) salvar.addEventListener('click', function () {
      lerForm();
      var f = m.form;
      var frases = f.frases.split(';').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 10);
      if (f.pergunta.trim().length < 5) { f.erro = 'A pergunta precisa ter pelo menos 5 caracteres.'; drawer(); return; }
      if (f.resposta.trim().length < 10) { f.erro = 'A resposta precisa ter pelo menos 10 caracteres.'; drawer(); return; }
      m.salvando = true; f.erro = null; drawer();
      P().aprovar(f.id, f.pergunta.trim(), f.resposta.trim(), frases, f.perfis).then(function () {
        if (st.modal !== m) return;
        m.salvando = false; m.form = null; m.msg = 'Resposta aprovada e guardada. A IA passa a consultá-la; ela também entra na bateria de testes.';
        st.aprovadas = null; recarregaConversa(m);
      }, function (e) {
        if (st.modal !== m) return;
        m.salvando = false; f.erro = (e && e.message) || 'Não consegui guardar a aprovação.'; drawer();
      });
    });
  }

  function recarregaConversa(m) {
    P().abrir(m.id).then(function (d) { if (st.modal === m) { m.dados = d; drawer(); } }, function () { if (st.modal === m) drawer(); });
    if (st.aba === 'fila') { var n = ++carga; P().fila(st.dias, st.incluirRevisadas).then(function (d) { if (n === carga) { st.fila = d; sh.renderPanel(); if (st.modal === m) drawer(); } }, function () {}); }
  }

  function bind() {
    var on = function (id, ev, fn) { var e = document.getElementById(id); if (e) e.addEventListener(ev, fn); };
    on('irvRetry', 'click', carregar);
    document.querySelectorAll('.irvAbaBtn').forEach(function (b) { b.addEventListener('click', function () {
      var a = b.getAttribute('data-aba'); if (a === st.aba) return; st.aba = a; carregar();
    }); });
    document.querySelectorAll('.irvDiasBtn').forEach(function (b) { b.addEventListener('click', function () {
      var d = Number(b.getAttribute('data-dias')); if (d === st.dias) return; st.dias = d; carregar();
    }); });
    document.querySelectorAll('.irvKpi').forEach(function (b) { b.addEventListener('click', function () {
      var f = b.getAttribute('data-fila'); st.filtroFila = st.filtroFila === f ? '' : f; sh.renderPanel();
    }); });
    on('irvIncluir', 'change', function (e) { st.incluirRevisadas = !!e.target.checked; carregar(); });
    document.querySelectorAll('.irvAbrir').forEach(function (b) { b.addEventListener('click', function () { abrir(b.getAttribute('data-id')); }); });
    document.querySelectorAll('.irvAtivar').forEach(function (b) { b.addEventListener('click', function () {
      b.disabled = true;
      P().ativar(b.getAttribute('data-id'), b.getAttribute('data-ativo') === '1').then(carregar, function () { b.disabled = false; });
    }); });
  }

  window.NX_MASTER_IA_REVISAO = { init: init, enter: enter, html: html, bind: bind, drawer: drawer, _state: st };
})();
