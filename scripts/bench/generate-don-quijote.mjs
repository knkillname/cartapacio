/* global console, process */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const OUT = process.argv[2] ?? join(process.cwd(), 'tmp/benchmarks/Don_Quijote');
const NOW = '2026-12-30T12:00:00+00:00';
let seed = 0x51_7a_9e_21;
function random() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function pick(items) {
  return items[Math.floor(random() * items.length)];
}
const created = new Set();

function write(rel, content) {
  const full = join(OUT, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
  created.add(rel);
}

function frontMatter(tags, extra = {}) {
  const lines = ['---', 'mime: application/x-cartapacio-note'];
  for (const [key, value] of Object.entries(extra)) lines.push(`${key}: ${JSON.stringify(value)}`);
  lines.push(`created: ${NOW}`, `updated: ${NOW}`);
  if (tags.length > 0) {
    lines.push('tags:');
    for (const tag of tags) lines.push(`  - ${tag}`);
  }
  lines.push('---', '');
  return lines.join('\n');
}

function relLink(fromBase, targetBase) {
  const fromDir = fromBase.includes('/') ? fromBase.slice(0, fromBase.lastIndexOf('/')) : '';
  const fromParts = fromDir ? fromDir.split('/') : [];
  const targetParts = targetBase.split('/');
  let common = 0;
  while (
    common < fromParts.length &&
    common < targetParts.length &&
    fromParts[common] === targetParts[common]
  ) {
    common += 1;
  }
  const parts = [];
  for (let i = common; i < fromParts.length; i += 1) parts.push('..');
  parts.push(...targetParts.slice(common));
  const rel = parts.join('/') + '.md';
  return /\s/u.test(rel) ? `<${rel}>` : rel;
}

function note({ base, tags = [], extra = {}, body }) {
  write(`${base}.md`, `${frontMatter(tags, extra)}\n${body.trim()}\n`);
}

const books = [
  'Amadís de Gaula',
  'Don Belianís de Grecia',
  'Tirante el Blanco',
  'Palmerín de Inglaterra',
  'Espejo de caballerías',
  'Olivante de Laura',
  'Felixmarte de Hircania',
  'Platir',
  'Florambel de Lucea',
  'Lisuarte de Grecia',
  'Amadís de Grecia',
  'Florisel de Niquea',
  'Claribalte',
  'Esplandian',
  'Polindo',
  'Cirongilio de Tracia',
  'Bernardo del Carpio',
  'Roncesvalles',
  'Caballero del Febo',
  'Espejo de príncipes y caballeros',
  'Oliveros de Castilla',
  'Arturo de Bretaña',
  'Tristán de Leonís',
  'Lanzarote del Lago',
  'Perceval',
  'Galaor',
  'El doncel del mar',
  'Lepolemo',
  'Florando de Inglaterra',
  'Valerián de Hungría',
  'Roselao de Grecia',
  'Flor de caballerías',
  'Silves de la Selva',
  'Rogel de Grecia',
  'Guarismondo',
  'Marsindo',
  'Polidoro',
  'Lidamarte de Armenia',
  'Fierabrás',
  'La doncella Plácida',
  'Clarián de Landanís',
  'Floriseo',
  'Garao',
  'Belianís de Grecia',
  'Nuevo Amadís',
  'Caballero de la Cruz',
  'Cid Ruy Díaz',
  'Bernerardo',
  'Bravonel',
  'Morgante'
].map((name) => ({ name, base: `Libros/${name}` }));

const places = [
  ['La Mancha', 'Lugares/La Mancha'],
  ['Campo de Montiel', 'Lugares/Campo de Montiel'],
  ['Puerto Lápice', 'Lugares/Puerto Lápice'],
  ['Venta de Palomeque', 'Lugares/Venta de Palomeque'],
  ['Sierra Morena', 'Lugares/Sierra Morena'],
  ['Cueva de Montesinos', 'Lugares/Cueva de Montesinos'],
  ['Ruidera', 'Lugares/Lagunas de Ruidera'],
  ['El Toboso', 'Lugares/El Toboso'],
  ['Argamasilla de Alba', 'Lugares/Argamasilla de Alba'],
  ['Barcelona', 'Lugares/Barcelona'],
  ['Aragón', 'Lugares/Aragón'],
  ['Ínsula Barataria', 'Lugares/Ínsula Barataria'],
  ['Castillo de los Duques', 'Lugares/Castillo de los Duques'],
  ['Molinos de viento', 'Lugares/Molinos de viento'],
  ['Rebaño de ovejas', 'Lugares/Rebaño de ovejas'],
  ['Venta de Maritornes', 'Lugares/Venta de Maritornes'],
  ['Bosque de encinas', 'Lugares/Bosque de encinas'],
  ['Prado de la batalla', 'Lugares/Prado de la batalla'],
  ['Río Ebro', 'Lugares/Río Ebro'],
  ['Puente de las tres arcadas', 'Lugares/Puente de las tres arcadas'],
  ['Casa de Alonso Quijano', 'Lugares/Casa de Alonso Quijano'],
  ['Corral de los caballeros', 'Lugares/Corral de los caballeros'],
  ['Caminos de Toledo', 'Lugares/Caminos de Toledo'],
  ['Venta de Juan Palomeque', 'Lugares/Venta de Juan Palomeque']
].map(([name, base]) => ({ name, base }));

const friends = [
  'Sancho Panza',
  'Alonso Quijano',
  'Aldonza Lorenzo',
  'Teresa Panza',
  'La sobrina',
  'El ama',
  'El barbero',
  'El cura',
  'Cide Hamete Benengeli',
  'Ginés de Pasamonte',
  'El Caballero del Bosque',
  'El Caballero de los Espejos',
  'El Caballero de la Blanca Luna',
  'Sanson Carrasco',
  'Dulcinea del Toboso',
  'Maritornes',
  'La Duquesa',
  'El Duque',
  'Ana Félix',
  'Ricote',
  'Don Antonio Moreno',
  'Roque Guinart',
  'Basilio',
  'Quiteria',
  'Camacho el rico',
  'Andrés el pastor',
  'Marcela',
  'Grisóstomo',
  'Dorotea',
  'Luscinda',
  'Cardenio',
  'Fernando',
  'Zoraida',
  'El cautivo'
].map((name) => ({ name, base: `Personajes/Amigos/${name}` }));

const enemies = [
  'Los Yangueses',
  'El vizcaíno',
  'Los galeotes',
  'El oidor',
  'El canónigo',
  'El eclesiástico',
  'El lacayo Tosilos',
  'El morisco Ricote',
  'Los encantadores',
  'El sabio Frestón',
  'Los molinos gigantes',
  'El rey de los gatos',
  'La dueña Dolorida',
  'El Caballero de la Nariz',
  'El Caballero de la Sierra',
  'El escuadrón de cabras',
  'Los mercaderes de Toledo',
  'El comisario de la Hermandad',
  'El ventero',
  'Los cuadrilleros',
  'El bachiller del sayo',
  'La fantasma de la cabeza encantada',
  'El monstruo de la cueva',
  'Los perros de la venta',
  'El león manso',
  'El cabrero desconfiado',
  'El juez de la ínsula',
  'El médico de la ínsula',
  'Los falsos embajadores',
  'El barco encantado',
  'La batalla de los cueros de vino',
  'El rebuzno de las aldeanas',
  'El caballo de madera',
  'El conde de los azotes',
  'El señor de los espejos'
].map((name) => ({ name, base: `Personajes/Enemigos/${name}` }));

const objects = [
  'Rocinante',
  'El rucio',
  'La bacía de barbero',
  'El yelmo de Mambrino',
  'La lanza',
  'El escudo',
  'El libro de caballerías',
  'La maleta de Cardenio',
  'La caja de plomo',
  'Los papeles de Ginés',
  'La espada de don Quijote',
  'El sayo de Sancho',
  'Las alforjas',
  'La ínsula',
  'El barco encantado',
  'La cabeza encantada',
  'El retablo de Maese Pedro',
  'La carreta de las cortes de la muerte',
  'Los cueros de vino',
  'La jaula de don Quijote'
].map((name) => ({ name, base: `Objetos/${name}` }));

const storySeeds = [
  'La primera salida de don Quijote',
  'La aventura de los molinos de viento',
  'La batalla de los rebaños',
  'La venta de Palomeque',
  'La historia del cautivo',
  'El curioso impertinente',
  'La batalla de los cueros de vino',
  'La procesión de los disciplinantes',
  'La cueva de Montesinos',
  'El retablo de Maese Pedro',
  'La ínsula Barataria',
  'La aventura del barco encantado',
  'La dueña Dolorida',
  'El caballero de la Blanca Luna',
  'El retorno a la aldea',
  'El encuentro con Roque Guinart',
  'La visita a Barcelona',
  'La historia de Ana Félix',
  'El gobierno de Sancho',
  'La aventura de los leones',
  'La batalla contra el vizcaíno',
  'La liberación de los galeotes',
  'La penitencia en Sierra Morena',
  'La carta de Dulcinea',
  'El yelmo de Mambrino',
  'La venta de Maritornes',
  'La doncella Dorotea',
  'La historia de Cardenio',
  'La caja de plomo de Cide Hamete',
  'La cabeza encantada de Barcelona',
  'La batalla de la ínsula',
  'La despedida de los duques',
  'El sueño de don Quijote',
  'La locura de Cardenio',
  'El caballero del Bosque',
  'La historia del barbero',
  'La pastora Marcela',
  'La comida en la venta',
  'El cuento de los cabreros',
  'La procesión de las aldeanas',
  'El cambio de nombre de Rocinante',
  'La ceremonia de la armazón',
  'La aventura de los galeotes',
  'La boda de Camacho',
  'La cueva de Montesinos revisitada',
  'El gobierno de la ínsula',
  'La batalla de los cueros',
  'La novela del cautivo',
  'La salida de Sancho por su ínsula',
  'La vuelta de don Quijote a casa',
  'El testamento de Alonso Quijano',
  'La plática de los cabreros',
  'La historia de Leandra',
  'La batalla de los perros',
  'La aventura del león',
  'La visita a los duques',
  'La máquina del caballo de madera',
  'La ínsula y sus leyes',
  'La historia de Teresa Panza',
  'La carta de Sancho a Teresa',
  'El repique de campanas',
  'La partida hacia Barcelona',
  'La playa de Barcelona',
  'El encuentro con el caballero de la Blanca Luna',
  'La derrota de don Quijote',
  'El regreso del caballero vencido',
  'La promesa de Sancho',
  'La aldea de don Quijote',
  'El arroyo de las tres ventas',
  'La historia de los falsos cautivos',
  'La procesión de los santos',
  'La venta de las alforjas',
  'El hallazgo de la caja',
  'La danza de los cabreros',
  'La noche en el castillo',
  'El banquete de los duques',
  'La despedida de Altisidora',
  'La aventura de los tres labradores',
  'La voz de la ínsula',
  'El juicio de Sancho',
  'La villa de los espejos',
  'La fuente de los secretos',
  'El caballo de Troya de madera',
  'La batalla de los ejércitos',
  'La cena de Sancho',
  'El relato del morisco',
  'La última aventura',
  'La vuelta a la cordura'
].map((name, index) => ({
  name,
  base: `Historias/${name}`,
  index
}));

const stories = [
  ...storySeeds,
  ...Array.from({ length: 68 }, (_, index) => ({
    name: `Relato del camino ${index + 1}`,
    base: `Historias/Relato del camino ${index + 1}`,
    index: 100 + index
  }))
];

const prose = [
  'En aquel lugar de la Mancha, de cuyo nombre no quiero acordarme, don Quijote tomó la pluma para dejar memoria de sus andanzas.',
  'Sancho Panza miraba los caminos con la prudencia de quien conoce el polvo y las piedras de cada vereda.',
  'Rocinante caracoleó con la dignidad de un corcel imperial antes de seguir el paso lento del rucio.',
  'Los libros de caballerías habían encendido en su ánimo el deseo de restaurar la justicia andante.',
  'A lo lejos se dibujaban veinte molinos de viento que parecían gigantes de brazos largos.',
  'La bacía del barbero relucía al sol como si fuese el yelmo de Mambrino.',
  'Dulcinea del Toboso era nombrada en cada venta, en cada encrucijada y en cada sueño del caballero.',
  'El cura y el barbero discutían sobre los libros mientras la sobrina escuchaba junto al fuego.',
  'Cide Hamete Benengeli anotaba las hazañas con tinta menuda y letra apretada.',
  'Entre risas y proverbios, Sancho recordaba los refranes de su tierra y la promesa de la ínsula.'
];

function paragraphs(count, prefix = '') {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const p = pick(prose);
    out.push(`${prefix}${p} ${pick(prose)}`);
  }
  return out.join('\n\n');
}

function linksFor(fromBase, targets, count = 4) {
  const chosen = [];
  const used = new Set();
  for (let i = 0; i < count; i += 1) {
    const target = pick(targets);
    if (used.has(target)) continue;
    used.add(target);
    chosen.push(target);
  }
  return chosen
    .map((target) => `- [${target.split('/').at(-1)}](${relLink(fromBase, target)})`)
    .join('\n');
}

function tableBlock(seedNumber) {
  return [
    '| Tramo | Distancia | Número de ventas |',
    '| --- | ---: | ---: |',
    `| La Mancha → Puerto Lápice | ${8 + (seedNumber % 7)} leguas | ${2 + (seedNumber % 3)} |`,
    `| Puerto Lápice → Sierra Morena | ${11 + (seedNumber % 5)} leguas | ${3 + (seedNumber % 4)} |`,
    `| Sierra Morena → El Toboso | ${14 + (seedNumber % 6)} leguas | ${1 + (seedNumber % 2)} |`,
    `| El Toboso → Barcelona | ${29 + (seedNumber % 8)} leguas | ${4 + (seedNumber % 3)} |`
  ].join('\n');
}

function formulaBlock(seedNumber) {
  return `La distancia estimada entre dos ventas sigue la proporción $d = v \\cdot t$, y el tiempo total del viaje se resume como:\n\n$$\nT = \\sum_{i=1}^{n} \\frac{d_i}{v_i} + ${seedNumber % 5}\n$$`;
}

function mermaidBlock(seedNumber) {
  return [
    '```mermaid',
    'flowchart LR',
    '  A[La Mancha] --> B[Puerto Lápice]',
    `  B --> C[${seedNumber % 2 === 0 ? 'Sierra Morena' : 'El Toboso'}]`,
    '  C --> D[Barcelona]',
    '```'
  ].join('\n');
}

function taskBlock(seedNumber) {
  const n = 2 + (seedNumber % 6);
  const lines = ['## Tareas del camino', ''];
  for (let i = 0; i < n; i += 1) {
    lines.push(
      `- [${i % 3 === 0 ? 'x' : ' '}] ${pick([
        'Revisar el yelmo de Mambrino',
        'Preguntar al ventero por Dulcinea',
        'Anotar el refrán de Sancho',
        'Contar los molinos de viento',
        'Guardar la carta para Teresa Panza',
        'Comprobar el camino a Barcelona'
      ])} ${seedNumber}-${i}`
    );
  }
  return lines.join('\n');
}

function writePage(base, tags, body, options = {}) {
  note({
    base,
    tags,
    extra: options.extra ?? {},
    body
  });
}

// Root page
writePage(
  'Don_Quijote',
  ['quijote', 'cartapacio', 'viaje'],
  [
    '# Don Quijote de la Mancha',
    '',
    'Cartapacio personal de Alonso Quijano, llamado don Quijote de la Mancha, donde se guardan libros, lugares, personajes y relaciones de su camino.',
    '',
    '## Libros de caballerías',
    books
      .slice(0, 12)
      .map((b) => `- [${b.name}](${relLink('Don_Quijote', b.base)})`)
      .join('\n'),
    '',
    '## Lugares y personajes',
    linksFor('Don_Quijote', [...places.map((x) => x.base), ...friends.map((x) => x.base)], 12),
    '',
    tableBlock(1),
    '',
    formulaBlock(1),
    '',
    mermaidBlock(1),
    '',
    taskBlock(1)
  ].join('\n')
);

// Books
for (let i = 0; i < books.length; i += 1) {
  const b = books[i];
  const relatedPlaces = places.slice(i % 8, (i % 8) + 4).map((x) => x.base);
  const tasks = i % 3 === 0 ? `\n\n${taskBlock(i)}` : '';
  const table = i % 7 === 0 ? `\n\n${tableBlock(i)}` : '';
  writePage(
    b.base,
    ['libros', 'caballeria', ...(i % 4 === 0 ? ['clasicos'] : [])],
    [
      `# ${b.name}`,
      '',
      paragraphs(2 + (i % 3)),
      '',
      `## Referencias`,
      linksFor(b.base, relatedPlaces, 4),
      table,
      tasks
    ].join('\n'),
    i % 11 === 0 ? { extra: { title: `Legado de ${b.name}` } } : {}
  );
}

// Places (some with bundles/SVG)
for (let i = 0; i < places.length; i += 1) {
  const p = places[i];
  const related = [
    ...friends.slice(i % 12, (i % 12) + 3),
    ...enemies.slice(i % 10, (i % 10) + 2)
  ].map((x) => x.base);
  const blocks = [
    `# ${p.name}`,
    '',
    paragraphs(2 + (i % 4)),
    '',
    '## Gentes del lugar',
    linksFor(p.base, related, 4)
  ];
  if (i % 5 === 0) blocks.push('', tableBlock(i));
  if (i % 6 === 0) blocks.push('', formulaBlock(i));
  if (i % 8 === 0) blocks.push('', mermaidBlock(i));
  if (i % 4 === 0) blocks.push('', taskBlock(i));
  if (i % 4 === 0) {
    const assetName = `Mapa_${i}.svg`;
    const assetRel = `${p.base}/${assetName}`;
    write(
      assetRel,
      `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="#f4e7c3"/><text x="12" y="64" font-size="16">${p.name}</text></svg>`
    );
    blocks.push('', `![Mapa de ${p.name}](${relLink(p.base, `${p.base}/${assetName}`)})`);
  }
  writePage(p.base, ['lugares', 'viaje', ...(i % 3 === 0 ? ['mancha'] : [])], blocks.join('\n'));
}

// Friends and enemies
for (const [list, kind] of [
  [friends, 'amigos'],
  [enemies, 'enemigos']
]) {
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    const targets = [
      ...stories.slice(i % 30, (i % 30) + 2).map((x) => x.base),
      ...places.slice((i + 3) % 20, ((i + 3) % 20) + 2).map((x) => x.base),
      ...(kind === 'amigos' ? enemies : friends).slice(i % 8, (i % 8) + 2).map((x) => x.base)
    ];
    const blocks = [
      `# ${c.name}`,
      '',
      paragraphs(1 + (i % 3)),
      '',
      `## Relaciones de ${kind}`,
      linksFor(c.base, targets, 4)
    ];
    if (i % 7 === 0) blocks.push('', formulaBlock(i));
    if (i % 5 === 0) blocks.push('', mermaidBlock(i));
    if (i % 4 === 0) blocks.push('', taskBlock(i));
    writePage(
      c.base,
      ['personajes', kind, ...(kind === 'amigos' ? ['escudero'] : ['desafio'])],
      blocks.join('\n')
    );
  }
}

// Objects
for (let i = 0; i < objects.length; i += 1) {
  const o = objects[i];
  const targets = [
    ...stories.slice(i % 40, (i % 40) + 2).map((x) => x.base),
    ...friends.slice(i % 12, (i % 12) + 2).map((x) => x.base)
  ];
  writePage(
    o.base,
    ['objetos', 'viaje'],
    [
      `# ${o.name}`,
      '',
      paragraphs(1 + (i % 2)),
      '',
      '## Apariciones',
      linksFor(o.base, targets, 4),
      i % 3 === 0 ? `\n${taskBlock(i + 20)}` : ''
    ]
      .filter(Boolean)
      .join('\n')
  );
}

// Stories
for (const story of stories) {
  const i = story.index;
  const targets = [
    ...friends.slice(i % 20, (i % 20) + 2).map((x) => x.base),
    ...enemies.slice(i % 18, (i % 18) + 2).map((x) => x.base),
    ...places.slice(i % 14, (i % 14) + 2).map((x) => x.base),
    ...books.slice(i % 20, (i % 20) + 1).map((x) => x.base)
  ];
  if (i % 10 === 0) targets.push('Personajes/Amigos/Sancho Panza');
  const blocks = [
    `# ${story.name}`,
    '',
    paragraphs(3 + (i % 5)),
    '',
    '## Personajes y lugares',
    linksFor(story.base, targets, 5)
  ];
  if (i % 6 === 0) blocks.push('', tableBlock(i));
  if (i % 7 === 0) blocks.push('', formulaBlock(i));
  if (i % 9 === 0) blocks.push('', mermaidBlock(i));
  if (i % 2 === 0) blocks.push('', taskBlock(i + 100));
  writePage(
    story.base,
    ['historias', 'viaje', ...(i % 4 === 0 ? ['quijote'] : [])],
    blocks.join('\n')
  );
}

// Journal entries under Bitácora
for (let day = 1; day <= 18; day += 1) {
  const dd = String(day).padStart(2, '0');
  const base = `Bitácora/2026/12/2026-12-${dd}`;
  writePage(
    base,
    ['diario', 'viaje'],
    [
      `# 2026-12-${dd}`,
      '',
      paragraphs(1 + (day % 3)),
      '',
      linksFor(
        base,
        stories.slice(day, day + 4).map((x) => x.base),
        3
      ),
      day % 3 === 0 ? `\n${taskBlock(day + 300)}` : ''
    ]
      .filter(Boolean)
      .join('\n')
  );
}

// Large manuscript notes: stress full-body parsing without inline links/tasks.
function largeManuscript(lines) {
  const out = ['# Manuscrito extenso'];
  for (let i = 0; i < lines; i += 1) {
    if (i % 400 === 0) out.push(`\n## Capítulo ${Math.floor(i / 400) + 1}\n`);
    out.push(`${prose[i % prose.length]} ${prose[(i + 3) % prose.length]}\n`);
  }
  return out.join('\n');
}

writePage(
  'Historias/Manuscrito de la primera salida',
  ['historias', 'manuscrito'],
  largeManuscript(46000)
);
writePage('Historias/Dialogos con Sancho', ['historias', 'manuscrito'], largeManuscript(18000));

// Ignored archive pages
for (let i = 0; i < 40; i += 1) {
  write(
    `Archivo/Copia ${i + 1}.md`,
    `${frontMatter(['archivo'])}\n# Copia ${i + 1}\n\n${paragraphs(2)}\n`
  );
}

// Plain assets outside bundles
write(
  'Recursos/Escudo.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#c9a227"/></svg>'
);

// Notebook config
write(
  'cartapacio.toml',
  `initial_page = "Don_Quijote.md"\nignored_folders = ["Archivo"]\n\n[journal]\nfolder = "Bitácora"\n`
);

console.log(
  JSON.stringify({
    output: OUT,
    notes: [...created].filter((x) => x.endsWith('.md')).length,
    assets: [...created].filter((x) => !x.endsWith('.md')).length
  })
);
