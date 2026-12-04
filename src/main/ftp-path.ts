export async function listAtRoot<T>(
  client: { cd(path: string): Promise<unknown>; list(): Promise<T> },
  root: string
): Promise<T> {
  await client.cd(root)
  return client.list()
}
