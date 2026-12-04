export async function listAtPath<T>(
  client: { cd(path: string): Promise<unknown>; list(): Promise<T> },
  path: string
): Promise<T> {
  await client.cd(path)
  return client.list()
}
