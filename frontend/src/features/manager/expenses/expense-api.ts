import { managerRequest, type Collection } from '../workspace/manager-api'

export type Category = { id: number; name: string; is_active: boolean }

export async function fetchAllCategories(): Promise<Category[]> {
  const all: Category[] = []
  for (let page = 1; page <= 20; page++) {
    const result = await managerRequest<Collection>(`expense-categories?page=${page}`)
    all.push(...(result.data as unknown as Category[]))
    if (!result.meta || page >= result.meta.last_page) break
  }
  return all
}
