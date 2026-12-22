/* Ícones do Portal (21/12/2026, pedido do Luis).
   Os caracteres que a fonte do Portal não tem (setas, triângulos, ✓, ✕, ⚠, ≥, ⋯ e emojis) viraram ícones SVG,
   no traço dos outros ícones do Portal: viewBox 16, currentColor, traço 1.6 com pontas redondas.
   O tamanho é em em (.nxIco no shell.css): o ícone acompanha o texto em volta e o A+.
   Uso:  NX_ICONE('seta-direita')            -> '<svg class="nxIco" ...>'   (HTML montado em texto)
         NX_ICONE('aviso', 'outraClasse')    -> com uma classe a mais
         NX_ICONE_EL('sobe')                 -> elemento <svg> (para quem monta a tela com createElement)
   Nome que não existe dá erro na hora (não some em silêncio). Não use caractere especial no lugar: a guarda de fontes acusa. */
(function () {
  'use strict';
  var T = ' fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  var C = ' fill="currentColor"';
  var D = {
    'seta-direita': '<path d="M2.5 8h11M9.5 4l4 4-4 4"' + T + '/>',
    'seta-esquerda': '<path d="M13.5 8h-11M6.5 4l-4 4 4 4"' + T + '/>',
    'seta-cima': '<path d="M8 13.5v-11M4 6.5l4-4 4 4"' + T + '/>',
    'seta-baixo': '<path d="M8 2.5v11M4 9.5l4 4 4-4"' + T + '/>',
    'sobe': '<path d="M8 2.6 14.2 12.6H1.8z"' + C + '/>',
    'desce': '<path d="M8 13.4 1.8 3.4h12.4z"' + C + '/>',
    'estavel': '<rect x="4" y="6.4" width="8" height="3.2" rx="1"' + C + '/>',
    'chevron-direita': '<path d="M6 3.5 10.5 8 6 12.5"' + T + '/>',
    'maior-igual': '<path d="M4 2.5l8 3.5-8 3.5M4 13h8"' + T + '/>',
    'mais': '<circle cx="3" cy="8" r="1.4"' + C + '/><circle cx="8" cy="8" r="1.4"' + C + '/><circle cx="13" cy="8" r="1.4"' + C + '/>',
    'check': '<path d="M3 8.5l3.2 3.2L13 4.5"' + T + '/>',
    'check-circulo': '<circle cx="8" cy="8" r="6.2"' + T + '/><path d="M5.2 8.2l2 2 3.8-4.2"' + T + '/>',
    'fechar': '<path d="M4 4l8 8M12 4l-8 8"' + T + '/>',
    'aviso': '<path d="M8 2.2 14.3 13.3H1.7z"' + T + '/><path d="M8 6.4v3.2"' + T + '/><circle cx="8" cy="11.4" r=".9"' + C + '/>',
    'cadeado': '<rect x="3.5" y="7" width="9" height="7" rx="1.5"' + T + '/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"' + T + '/>',
    'cronometro': '<circle cx="8" cy="9" r="5"' + T + '/><path d="M8 9V6.6M6.5 2.2h3M12 4.8l.9-.9"' + T + '/>',
    'ampulheta': '<path d="M4 2.2h8M4 13.8h8M5 2.2v2.1c0 1.7 3 2.4 3 3.7s-3 2-3 3.7v2.1M11 2.2v2.1c0 1.7-3 2.4-3 3.7s3 2 3 3.7v2.1"' + T + '/>',
    'frasco': '<path d="M6 2.2h4M6.8 2.2v4.4L3.2 12.6A1 1 0 0 0 4.1 14h7.8a1 1 0 0 0 .9-1.4L9.2 6.6V2.2M4.9 10h6.2"' + T + '/>',
    'ponto': '<circle cx="8" cy="8" r="4.2"' + C + '/>',
    'ponto-vazio': '<circle cx="8" cy="8" r="3.8"' + T + '/>',
    'talheres': '<path d="M4.5 2v3.5a1.5 1.5 0 0 0 3 0V2M6 7v7M11.5 14V2c-1.4 1-2 2.8-2 4.6V9h2"' + T + '/>',
    'sol': '<circle cx="8" cy="8" r="2.8"' + T + '/><path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M3.5 12.5l1-1M11.5 4.5l1-1"' + T + '/>',
    'grafico': '<path d="M2.5 13.5h11M4.5 11V8M8 11V4M11.5 11V6.5"' + T + '/>',
    'pessoas': '<circle cx="6" cy="5.5" r="2.2"' + T + '/><path d="M2 13.3c0-2.2 1.8-3.9 4-3.9s4 1.7 4 3.9M10.6 3.5a2 2 0 0 1 0 4M11.6 9.6c1.4.5 2.4 1.9 2.4 3.7"' + T + '/>',
    'prancheta': '<rect x="3.5" y="3" width="9" height="11" rx="1.5"' + T + '/><rect x="6" y="1.8" width="4" height="2.4" rx=".8"' + T + '/><path d="M6 7.5h4M6 10.5h4"' + T + '/>',
    'camera': '<path d="M2.5 5.5h2.2L6 3.8h4l1.3 1.7h2.2v7h-11z"' + T + '/><circle cx="8" cy="8.8" r="2.2"' + T + '/>'
  };
  function svg(nome, classe) {
    if (!Object.prototype.hasOwnProperty.call(D, nome)) throw new Error('NX_ICONE: ícone desconhecido "' + nome + '"');
    return '<svg class="nxIco' + (classe ? ' ' + classe : '') + '" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' + D[nome] + '</svg>';
  }
  function elemento(nome, classe) {
    var t = document.createElement('template');
    t.innerHTML = svg(nome, classe);
    return t.content.firstChild;
  }
  window.NX_ICONE = svg;
  window.NX_ICONE_EL = elemento;
  window.NX_ICONE_NOMES = Object.keys(D);
})();
