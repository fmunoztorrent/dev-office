# Cuerpos 3D: tu propio personaje

*[English](bodies.md)*

Un personaje de la oficina puede llevar un modelo 3D hecho por ti. Esta página es el contrato: qué debe tener el archivo, qué hace la oficina con él y cómo lo dibuja un motor gráfico.

## Traer uno

1. **Hazlo.** Lo más fácil es [VRoid Studio](https://vroid.com/en/studio), que es gratis y exporta `.vrm`. También sirven Blender, Mixamo y otros.
2. **Impórtalo** en el computador donde corre tu oficina: ⚙ › Empresa › Personajes › **Cuerpo 3D** › **Importar…**. El mismo campo está en la ficha de [los personajes que trabajan para ti](characters.es.md).
3. **Guarda.** Un motor que dibuja cuerpos 3D lo muestra enseguida; los demás siguen con el dibujo de la oficina.

Desde una terminal:

```bash
dev-team-office bodies check mi-personaje.vrm
dev-team-office bodies add mi-personaje.vrm --role backend
```

`check` no necesita la oficina: dice si el archivo sirve y, si no, todo lo que le falta.

## Qué debe tener el archivo

| | Obligatorio | |
|---|---|---|
| **Formato** | Un solo glTF 2.0 binario: `.vrm` (1.0 o 0.x) o `.glb` | Todo adentro. Sin compresión Draco ni otras |
| **Esqueleto** | Los 15 huesos de abajo | En un `.vrm`, los que declara. En un `.glb`, por su nombre: los de VRM, los de Mixamo (`mixamorig:LeftForeArm`) o los de siempre (`upperarm_l`) |
| **Malla** | Unida a los huesos (una piel con pesos) | |
| **Pose** | De pie, con los brazos abiertos (T o A) | Sus animaciones no se usan: lo mueve la oficina |
| **Texturas** | PNG o JPEG | |
| **Caras** | Opcionales: pestañear, hablar, feliz, triste | En un `.vrm`, sus expresiones. En un `.glb`, formas llamadas `blink`, `mouthOpen`, `smile`, `sad` |

Los huesos: `hips`, `spine`, `head` y, a cada lado (`left…`, `right…`), `UpperArm`, `LowerArm`, `Hand`, `UpperLeg`, `LowerLeg` y `Foot`. Si los trae, también se conocen `chest`, `upperChest`, `neck`, los hombros, los dedos del pie y los ojos.

Sirve de cualquier altura: a todos se les dibuja del tamaño de una persona.

### Cuánto puede pesar

| | Liviano | Lo máximo |
|---|---|---|
| Archivo | 10 MB | 20 MB |
| Triángulos | 30.000 | 70.000 |
| Textura más grande | 2048 px | 4096 px |
| Materiales | 8 | 32 |
| Huesos | 128 | 512 |

Sobre «liviano» funciona, y la oficina te avisa que un celular lo va a sentir. Sobre «lo máximo» no entra.

### Qué no se usa

El vaivén del pelo y la ropa, sus propias animaciones, el contorno y el sombreado de dibujo animado de sus materiales (sus colores y texturas sí), y los dedos uno por uno.

## De quién es

Un `.vrm` dice quién lo hizo, su licencia y quién puede usarlo. La oficina lo muestra junto al nombre y no decide por ti: revísalo antes de usar el de otra persona.

**El archivo se queda en tu computador,** en `bodies/`, junto a la base de la oficina. Un personaje exportado como JSON lleva sólo la huella del archivo: quien lo importe ve el cuerpo si tiene el mismo archivo, y si no, el dibujo de la oficina. Quien mira tu oficina a distancia lo recibe para dibujarlo, como el resto del juego.

## Para un motor

El `cfg.body` de un personaje es un id o `null`. El motor se lo pide al kit:

```js
const body = await host.kit.openBody(actor.cfg.body); // null: esta oficina no lo tiene
if (body) {
  body.about.bones.leftHand;          // qué nodo del glTF es cada hueso
  body.about.front;                   // 1: mira a +z; -1: a -z
  body.about.tall;                    // su altura, en sus propias unidades
  body.about.faces.blink;             // [{ mesh, target, weight }]
  body.gltf;                          // el JSON del archivo
  body.read(accessor);                // { array, size, count, normalized }
  body.image(index);                  // { bytes, type }
}
```

- Ya viene revisado: los 15 huesos están, cuelgan uno del otro, y nada apunta fuera del archivo.
- Dibuja a la persona de siempre hasta que llegue, y cada vez que sea `null`.
- Guarda por su id lo que hiciste con él: varias personas pueden llevar el mismo.
- Un motor que no dibuja cuerpos no hace nada: el resto de `cfg` siempre está.

El contrato es `public/sdk/body.js` (sus tipos, `body.d.ts`): JavaScript sin dependencias, para que tus herramientas usen el mismo `checkBody(bytes)`. `BODY_SDK` es su versión.

## Qué contesta

`checkBody` da `{ ok, errors, warnings, about }`. Cada problema lleva un `code`:

| Error | Por qué |
|---|---|
| `format` · `broken` | No es un glTF 2.0 binario · está dañado, o apunta fuera de sus bytes |
| `outside` · `extension` | Necesita otros archivos · o algo que la oficina no puede abrir |
| `bones` (`missing`) · `twice` · `chain` | Faltan huesos · dos son el mismo · uno no cuelga del que debe |
| `skin` · `standing` · `picture` | La malla no sigue a los huesos · no está de pie · una textura no es PNG ni JPEG |
| `bytes` · `triangles` · `texture` · `materials` · `joints` | Pasa de lo máximo (`is`, `most`) |

Avisos: los mismos cinco pesos sobre «liviano», `arms` (no tiene los brazos abiertos), `face` (no puede pestañear) y `springs` (pelo que no se va a mecer).
