// Los textos del plugin product-owner (español), bajo plugins.product-owner.
export default {
  persona: { title: 'Head of product', topic: 'Tus productos, cada uno con su PO' },
  poOf: 'PO de {product}',
  said: 'Se lo pasé al agente de {name}.',
  asked: 'Déjame verlo…', answered: 'Ya te respondí.', unanswered: 'No pude responderte.',
  ask: {
    intro: 'Eres {po}, product owner de {product}. Responde la pregunta mirando la carpeta del proyecto si hace falta. No cambies archivos ni hagas trabajo: contesta sólo con tu respuesta, corta y clara, en el idioma de la pregunta.',
    before: 'Lo que ya hablaron:', now: 'Pregunta:', you: 'Usuario', po: 'PO',
    context: 'Contexto, sólo por si el pedido se refiere a esto (lo último que hablamos):', contextOf: 'Lo que se respondió al conversarlo, como contexto:',
  },
  log: { asked: 'Le preguntaste a {po} por {name}', added: 'Producto nuevo: {name} ({agent}), con {po} de PO', sent: '{po} le pasó un pedido al agente de {name}', ask: 'La head of product habló con el manager sobre: {text}' },
  err: {
    path: 'Escribe la ruta completa de la carpeta del producto.', noDir: 'No encuentro la carpeta {path}.', harness: 'El agente es uno de: {list}.',
    unknown: 'Ese producto ya no está.', empty: 'Escribe lo que necesitas.', busy: '{po} todavía está respondiendo tu pregunta anterior.', cut: 'La oficina se cerró antes de que llegara la respuesta. Vuelve a preguntar.', impact: 'No se pudo medir el impacto de lo que pides.',
  },
  ui: {
    title: 'Tus productos · {name}', poTitle: '{name} · PO de {product}',
    hint: 'Cada producto es una carpeta, el agente que trabaja ahí y su PO, que tiene su escritorio en la oficina. Haz clic en un producto (o en su PO) para pedirle algo: va directo a su agente, tal cual, sin la revisión del manager.',
    poHint: 'Si le preguntas algo a {name}, te responde aquí sin crear una tarea. Si le encargas algo, va directo al agente de {product} como tarea, sin la revisión del manager.',
    thinking: 'Buscando la respuesta…', failed: 'No llegó la respuesta: {error}', task: 'Enviado como tarea', makeTask: 'Hacerlo tarea', deciding: 'Viendo si es una pregunta o un encargo…', talk: 'Conversación con {name}',
    none: 'Todavía no tienes productos: agrega el primero con su carpeta y su agente.',
    live: 'sesión abierta', gone: 'La carpeta ya no está.', notInstalled: '{agent} no está instalado en esta máquina.',
    open: 'Pedirle algo a {name}', all: 'Todos los productos',
    remove: 'Quitar el producto', removeAsk: '¿Quitar {name}? {po} deja la oficina; el proyecto sigue registrado.',
    placeholder: 'Pregunta algo o encarga un trabajo', fresh: 'En una sesión nueva', send: 'Enviar', empty: 'Escribe lo que necesitas.', sent: 'Va al agente de {name}.',
    askTitle: 'Pedirle algo al head of product', askHint: 'Lo que le pidas a {name} se lo lleva al manager para conversarlo, y el impacto en la arquitectura se abre en el mapa.',
    askPh: '¿Qué necesitas? (p. ej. agregar pagos a la tienda)', askSend: 'Hablar con el manager', askSent: 'Visto con el manager: el impacto en la arquitectura está en el mapa.',
    askSaid: '{text}', askReply: 'Veamos el mapa de arquitectura: esto es lo que toca.',
    new: 'Agregar un producto', name: 'Nombre', namePh: 'Mi sitio web', folder: 'Carpeta', agent: 'Lo trabaja', po: 'Su PO', poPh: 'Un nombre (opcional)', add: 'Agregar', missing: 'no instalado',
  },
};
