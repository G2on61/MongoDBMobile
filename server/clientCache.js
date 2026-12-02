export function createClientCache(connect) {
  const clients = new Map()

  return {
    async get(connection) {
      let client = clients.get(connection.id)
      if (!client) {
        client = connect(connection)
        clients.set(connection.id, client)
        client.catch(() => {
          if (clients.get(connection.id) === client) {
            clients.delete(connection.id)
          }
        })
      }
      return client
    },
    values() {
      return [...clients.values()]
    },
  }
}
