/* Analíticos (30/11/2026, pedido do Luis): motivo REAL do erro, uma nova tentativa automática e registro do erro no banco.
   Usado pela Análise Geral (dashbi), Análise F&I (gestao) e Análise de Faturamentos. Não muda nenhuma conta.
   - de(resp, body) / deRede(): monta o erro com código e HTTP de verdade (o texto genérico some).
   - motivo(err): texto curto do motivo ("tempo limite", "servidor indisponível", "falha de rede"...).
   - comNovaTentativa(fn): chama fn(); se o erro for passageiro (tempo limite, 5xx, rede), espera 1,5 s e tenta mais UMA vez.
   - registrar({tela, funcao, inicio, fim, err}): grava em analiticos_erros (analiticos_registrar_erro). Nunca derruba a tela. */
(function () {
  'use strict';

  function estado(code, http) {
    if (code === '42501' || http === 403) return 'PERMISSION_DENIED';
    if (http === 401) return 'SESSION_EXPIRED';
    if (code === '22023') return 'INVALID_FILTER';
    if (code === 'P0002') return 'SCOPE_EMPTY';
    return 'BACKEND_ERROR';
  }

  function de(resp, body) {
    var code = (body && body.code) || null;
    return { state: estado(code, resp.status), codigo: code, http: resp.status, message: (body && body.message) || ('HTTP ' + resp.status) };
  }
  function deRede() { return { state: 'BACKEND_ERROR', codigo: 'REDE', http: 0, message: 'Falha de rede.' }; }
  function inesperado() { return { state: 'BACKEND_ERROR', codigo: 'RESPOSTA', http: 200, message: 'Resposta inesperada do servidor.' }; }

  function motivo(err) {
    if (!err) return 'erro desconhecido';
    var c = err.codigo, h = err.http;
    if (c === '57014') return 'tempo limite (o banco levou mais de 8 segundos)';
    if (c === 'REDE') return 'falha de rede (sem conexão com o servidor)';
    if (c === 'RESPOSTA') return 'resposta inesperada do servidor';
    if (err.state === 'PERMISSION_DENIED') return 'sem permissão para esta análise';
    if (err.state === 'SESSION_EXPIRED') return 'sessão expirada';
    if (err.state === 'INVALID_FILTER') return 'período inválido';
    if (h === 429 || c === '53300' || c === 'PGRST000' || c === 'PGRST001' || c === 'PGRST003') return 'servidor ocupado (fila de conexões cheia)';
    if (h >= 500) return 'servidor indisponível (HTTP ' + h + ')';
    return 'erro do servidor' + (c ? ' (código ' + c + ')' : (h ? ' (HTTP ' + h + ')' : ''));
  }

  function passageiro(err) {
    if (!err || err.state !== 'BACKEND_ERROR') return false;
    return err.codigo === '57014' || err.codigo === 'REDE' || err.http === 429 || err.http >= 500 || /^PGRST00[013]$/.test(String(err.codigo || '')) || err.codigo === '53300';
  }

  function comNovaTentativa(fn) {
    return fn().catch(function (err) {
      if (!passageiro(err)) return Promise.reject(err);
      return new Promise(function (ok) { setTimeout(ok, 1500); }).then(fn).then(null, function (err2) {
        if (err2 && typeof err2 === 'object') err2.tentativas = 2;
        return Promise.reject(err2);
      });
    });
  }

  function registrar(d) {
    try {
      var err = d.err || {};
      if (err.state === 'SESSION_EXPIRED') return;
      var cfg = window.NX_INTELLIGENCE_CONFIG || {};
      if (!cfg.supabaseUrl || !window.NX_AUTH || typeof window.NX_AUTH.getAccessToken !== 'function') return;
      window.NX_AUTH.getAccessToken().then(function (token) {
        if (!token) return;
        return fetch(cfg.supabaseUrl + '/rest/v1/rpc/analiticos_registrar_erro', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': cfg.supabasePublishableKey, 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({
            p_tela: String(d.tela || '').slice(0, 60), p_funcao: String(d.funcao || '').slice(0, 80),
            p_inicio: d.inicio || null, p_fim: d.fim || null,
            p_motivo: motivo(err).slice(0, 200), p_codigo: err.codigo ? String(err.codigo).slice(0, 20) : null,
            p_http: typeof err.http === 'number' ? err.http : null, p_tentativas: err.tentativas || 1
          })
        });
      }).catch(function () { /* registrar nunca derruba a tela */ });
    } catch (e) { /* idem */ }
  }

  window.NX_ANALITICOS_ERROS = { de: de, deRede: deRede, inesperado: inesperado, motivo: motivo, passageiro: passageiro, comNovaTentativa: comNovaTentativa, registrar: registrar };
})();
