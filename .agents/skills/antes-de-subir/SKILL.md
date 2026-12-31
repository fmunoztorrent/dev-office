---
name: antes-de-subir
description: Pasos para guardar y subir un cambio de Dev Team Office sin olvidar nada ni publicar lo que no se debe. Úsalo SIEMPRE antes de hacer commit, push, abrir o editar un PR, crear un tag o publicar una versión en este repositorio, que es público.
---

# Antes de subir

Sólo cuando te lo piden, y en una rama, nunca directo a `main`. «Deja todo en git» es pedirlo: guarda y sube lo pendiente siguiendo estos pasos, también los arreglos que te pidan después de ese mismo trabajo, sin volver a preguntar. Abrir o juntar un PR y publicar una versión se piden aparte. Este repositorio es **público**: lo que se sube queda en su historia aunque después se borre.

1. **Prueba:** `npm test` entero. Si cambió algo que se ve, míralo en un celular (402 × 874) y en un computador (1280 × 800), en los dos idiomas.
2. **Mira qué va, archivo por archivo** (`git status`, `git diff`). No va:
   - una clave, un token, una base ni un archivo de credenciales. No los abras: basta con que no estén;
   - un correo, la ruta de tu carpeta personal, ni una captura con datos reales;
   - algo que no se ha anunciado, tampoco nombrado en un comentario, un test o el CHANGELOG;
   - un archivo sin seguimiento que no hiciste tú: pregunta.

   Después, que lo mire también la máquina:

   ```bash
   node .agents/skills/antes-de-subir/scripts/leaks.mjs
   ```

   Con un hallazgo no se sube nada. Dice dónde está, nunca el valor: no lo copies tú en el chat, en un registro ni en el mensaje.
3. **Agrega por su ruta,** nunca `git add -A`, `git add .` ni `git commit -a`.
4. **Escribe el mensaje y léelo junto al código:** cada línea dice algo que el commit hace de verdad. Abre el módulo que nombras; su nombre puede engañar.
5. **Prueba el commit como quien lo clona:**

   ```bash
   node scripts/clean-check.mjs
   ```

6. **Revisa el texto que va fuera de git.** Ningún hook ve la descripción de un PR, un comentario ni las notas de una versión: escríbelo en un archivo fuera del repositorio, pásalo por `leaks.mjs --text <archivo>`, léelo y publica **ese** archivo (`--body-file`).
7. **Sube y compara:** el commit que tiene GitHub es el que tienes tú.
8. **Cuenta lo que quedó:** qué subió y dónde, qué dejaste afuera y qué no se probó.

## Lo que la revisión no ve

Una revisión en verde no es un permiso. Léelo tú con estas preguntas:

- **¿Nombra o describe algo que no se ha anunciado?** Tampoco se dice que «no va»: eso ya lo cuenta.
- **¿Un ejemplo salió de datos reales?** Un cliente, un proyecto, una conversación, una captura, o un personaje o una app que alguien creó en su oficina, se cambian por algo inventado.
- **¿Una prueba puede llegar a la oficina de verdad?** Corre los tests con `npm test`, que les da una carpeta personal vacía; un archivo suelto, con `node --import ./test/fixtures/isolate.mjs --test <archivo>`. Lo que una prueba lee de tu oficina puede terminar en un registro o en el commit.

## Lo que no se hace

- Saltarse un hook de git (`--no-verify`) o suavizar una revisión para que pase.
- Reescribir historia ya subida, sin que quien manda en el repositorio lo decida. Si se subió una clave, avisa de inmediato: se revoca, no basta con borrarla.
- Cambiar la configuración de git de otra persona.

Para publicar una versión, además, la sección «Publicar una versión» de [CONTRIBUTING.es.md](../../../CONTRIBUTING.es.md#publicar-una-versión).
