export interface Bookmark {
  chapter: number
  selected: string
  before: string
  after: string
}

export interface SavedBookmark extends Bookmark {
  id: string
}

export interface StoredBook {
  id: string
  title: string
  author?: string
  file: Blob
  sourceUrl?: string
  cover?: Blob
  chapter: number
  scrollY?: number
  lastOpenedAt?: number
  pinned?: boolean
  bookmarks?: SavedBookmark[]
  /** Bookmark saved by versions that supported only one per book. */
  bookmark?: Bookmark
}

export interface ContentsEntry {
  title: string
  path: string
  fragment: string
  children: ContentsEntry[]
}

export interface Section {
  path: string
  content: string
}

export interface ChapterBoundary {
  title: string
  startSection: number
  startFragment: string
  endSection: number
  endFragment: string
}

export interface OpenBook {
  title: string
  sections: Section[]
  contents: ContentsEntry[]
  chapters: ChapterBoundary[]
  resources: Map<string, { type: string; data: Blob }>
  styles: string[]
  usesFallback: boolean
  warnings: string[]
}
