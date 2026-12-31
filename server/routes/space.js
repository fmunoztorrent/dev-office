// The user's space (server/space.js): all they made or changed from the game, and where it is kept.
export function spaceRoutes(route, { space }) {
  route('GET', '/v1/space', () => space());
}
