const UNIDADES = [
  '',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];

const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];

const CENTENAS = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

function grupoExtenso(n) {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const partes = [];
  const c = Math.floor(n / 100);
  const resto = n % 100;
  if (c > 0) partes.push(CENTENAS[c]);
  if (resto > 0) {
    if (resto < 20) {
      partes.push(UNIDADES[resto]);
    } else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      partes.push(u > 0 ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d]);
    }
  }
  return partes.join(' e ');
}

function inteiroPorExtenso(valor) {
  if (valor === 0) return 'zero';
  const escalas = [
    { divisor: 1_000_000_000, singular: 'bilhão', plural: 'bilhões' },
    { divisor: 1_000_000, singular: 'milhão', plural: 'milhões' },
    { divisor: 1_000, singular: 'mil', plural: 'mil' },
    { divisor: 1, singular: '', plural: '' },
  ];

  const grupos = [];
  let restante = valor;
  for (const esc of escalas) {
    const q = Math.floor(restante / esc.divisor);
    restante %= esc.divisor;
    if (q > 0) {
      grupos.push({ q, texto: grupoExtenso(q), esc });
    }
  }

  return grupos
    .map((g, idx) => {
      const base =
        g.esc.divisor === 1_000 && g.q === 1
          ? 'mil'
          : g.esc.singular
            ? `${g.texto} ${g.q === 1 ? g.esc.singular : g.esc.plural}`
            : g.texto;
      if (idx === 0) return base;
      const conj = g.esc.divisor === 1 && (g.q < 100 || g.q % 100 === 0) ? ' e ' : ' ';
      return `${conj}${base}`;
    })
    .join('')
    .trim();
}

export function valorPorExtensoBRL(cents) {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  const reais = Math.floor(safe / 100);
  const centavos = safe % 100;

  if (reais === 0 && centavos === 0) {
    return 'zero real';
  }

  const partes = [];
  if (reais > 0) {
    const textoReais = inteiroPorExtenso(reais);
    const precisaDe = reais >= 1_000_000 && reais % 1_000_000 === 0;
    const unidade = reais === 1 ? 'real' : 'reais';
    partes.push(`${textoReais}${precisaDe ? ' de' : ''} ${unidade}`);
  }
  if (centavos > 0) {
    const textoCent = inteiroPorExtenso(centavos);
    const unidade = centavos === 1 ? 'centavo' : 'centavos';
    partes.push(`${textoCent} ${unidade}`);
  }

  return partes.join(' e ');
}
