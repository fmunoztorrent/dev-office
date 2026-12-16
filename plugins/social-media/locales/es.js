// Los textos del plugin social-media (español), bajo plugins.social-media.
export default {
  persona: { title: 'Community manager', topic: 'Redes sociales con la herramienta que elijas' },
  settings: { hint: 'Con qué publica. Su skill dice cómo escribir para cada red; esta herramienta, con qué. La oficina escribe cómo usarla en las carpetas de sus departamentos (tools/social-media.md), con el servidor MCP y los permisos que necesita; nunca publica ella. Por defecto un post queda como borrador o en la cola.' },
  presets: { 'buffer-claude': 'Buffer (el conector de tu cuenta de Claude)', buffer: 'Buffer (MCP, con su propio inicio de sesión)' },
  channels: { title: 'Tus redes' },
  when: { queue: 'a la cola (el próximo horario de cada canal)', schedule: 'programado para {at} (UTC: pásalo a la zona horaria de la cuenta, con la programación de la herramienta, nunca a la cola)', now: 'ahora mismo', draft: 'como borrador (una idea), sin publicar' },
  publish: { queue: 'A la cola en {names}', schedule: 'Programado en {names} para {at}', now: 'Publicar ahora en {names}', draft: 'Borrador para {names}' },
  brief: {
    channels: 'Usa la skill social-media (acción «Channels»): lista los canales conectados de la herramienta de publicación (tools/social-media.md): get_account y list_channels. No publiques ni cambies nada. Entrégalos con deliver_work, con data: { channels: [{ id, service, name }] } (service: linkedin, instagram, x, facebook, threads, tiktok, youtube…).',
    publish: 'Usa la skill social-media (acción «Publish»): publica el post «{title}» (abajo) con la herramienta de tools/social-media.md, {when}, en estos canales y sólo en ellos:',
    images: 'Con estas imágenes (súbelas con la herramienta y adjúntalas):', noImages: 'Sin imágenes.',
    published: 'El texto de cada red es el del post; si un canal no tiene el suyo, adapta el más cercano a su largo y su tono. Entrega con deliver_work lo que quedó en cada canal: data: { published: [{ channel, status, url }] }.',
  },
  err: {
    noTool: 'Todavía no tiene con qué publicar: elige su herramienta en ⚙ › Plugins › Community manager (Buffer).', noChannels: 'Marca al menos una red.',
    unknownChannel: 'no conozco el canal {id}: vuelve a leer tus redes', at: 'Elige una fecha y hora futura (al menos en 2 minutos y antes de un año).', when: 'cuándo es uno de: {list}', noneRead: 'Su agente no trajo ninguna red.',
  },
  ui: {
    where: 'Publicar en tus redes', reading: 'Está leyendo tus redes en Buffer…', unread: 'Todavía no leyó tus redes: su agente se las pide a tu herramienta (no publica nada).',
    read: 'Ver mis redes', reread: 'Volver a leerlas', readAt: 'Leídas a las {at}.', when: 'Cuándo', publish: 'Publicar',
    whenOpt: { queue: 'A la cola', schedule: 'Programar', now: 'Ahora', draft: 'Borrador' }, at: 'Fecha y hora', tipNets: 'Sus redes', tipNone: 'Todavía no leyó sus redes', tipReading: 'Leyendo sus redes…', nowAsk: '¿Publicar ahora en {names}?', sent: 'Está publicando en {names}: lo verás abajo.', setup: 'Elegir su herramienta',
  },
};
