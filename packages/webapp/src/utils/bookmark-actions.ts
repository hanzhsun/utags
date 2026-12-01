import { get } from 'svelte/store'
import * as m from '../paraglide/messages.js'
import { type DeleteActionType } from '../types/bookmarks.js'
import { DELETED_BOOKMARK_TAG } from '../config/constants.js'
import { commandManager } from '../stores/command-store.js'
import {
  AddTagCommand,
  RemoveTagCommand,
  type CommandExecutionResult,
} from '../lib/tag-commands.js'
import { bookmarks } from '../stores/stores.js'
import { isMarkedAsDeleted } from './bookmarks.js'

/**
 * Batch adds tags to selected bookmarks.
 * @param selectedBookmarkUrls An array of URLs of the bookmarks to update.
 * @param tagsToAdd An array of tags to add.
 * @returns A promise that resolves to the number of bookmarks actually affected.
 * @throws Error if no tags are provided or no bookmarks are selected, or if adding tags fails.
 */
export async function batchAddTagsToBookmarks(
  selectedBookmarkUrls: string[],
  tagsToAdd: string[]
): Promise<CommandExecutionResult | undefined> {
  if (tagsToAdd.length === 0) {
    throw new Error(m.BOOKMARK_FORM_TAGS_ERROR_EMPTY())
  }

  if (selectedBookmarkUrls.length === 0) {
    throw new Error(m.BATCH_TAG_ADD_MODAL_ERROR_NO_BOOKMARKS_SELECTED())
  }

  try {
    const addTagCommand = new AddTagCommand(selectedBookmarkUrls, tagsToAdd)
    await commandManager.executeCommand(addTagCommand)
    return addTagCommand.getExecutionResult()
  } catch (error) {
    throw new Error(
      m.BATCH_TAG_ADD_MODAL_ERROR_ADD_FAILED({
        errorDetails: error instanceof Error ? error.message : String(error),
      })
    )
  }
}

/**
 * Batch removes tags from selected bookmarks.
 * @param selectedBookmarkUrls An array of URLs of the bookmarks to update.
 * @param tagsToRemove An array of tags to remove.
 * @returns A promise that resolves to the number of bookmarks actually affected.
 * @throws Error if no tags are provided or no bookmarks are selected, or if removing tags fails.
 */
export async function batchRemoveTagsFromBookmarks(
  selectedBookmarkUrls: string[],
  tagsToRemove: string[]
): Promise<CommandExecutionResult | undefined> {
  if (tagsToRemove.length === 0) {
    throw new Error(m.BATCH_TAG_REMOVE_MODAL_ERROR_NO_TAGS_SELECTED())
  }

  if (selectedBookmarkUrls.length === 0) {
    throw new Error(m.BATCH_TAG_ADD_MODAL_ERROR_NO_BOOKMARKS_SELECTED())
  }

  try {
    const removeTagCommand = new RemoveTagCommand(
      selectedBookmarkUrls,
      tagsToRemove
    )
    await commandManager.executeCommand(removeTagCommand)
    return removeTagCommand.getExecutionResult()
  } catch (error) {
    throw new Error(
      m.BATCH_TAG_REMOVE_MODAL_ERROR_REMOVE_FAILED({
        errorDetails: error instanceof Error ? error.message : String(error),
      })
    )
  }
}

/**
 * Batches the deletion of bookmarks by marking them with a DELETED_BOOKMARK_TAG.
 * This is a "soft delete" operation. The bookmarks are not removed from the store
 * but are tagged as deleted and associated metadata is added.
 *
 * @param bookmarkUrls - A single URL string or an array of URL strings for the bookmarks to be "deleted".
 * @param options - Optional parameters for the operation.
 * @param options.skipConfirmation - If true, skips the confirmation dialog. Defaults to false.
 * @param options.actionType - Describes the context of the deletion (e.g., 'DELETE', 'SYNC', 'BATCH_DELETE_BOOKMARKS'). Defaults to 'DELETE'.
 * @param options.onSuccess - Callback function executed on successful "deletion".
 *                            Receives an undo function and the count of "deleted" bookmarks.
 * @param options.onError - Callback function executed if an error occurs.
 * @returns A promise that resolves with an object containing the success status,
 *          an optional undo function, the count of "deleted" bookmarks, and an optional error.
 *
 * @example
 * ```typescript
 * await batchDeleteBookmarks('https://example.com/bookmark1');
 *
 * await batchDeleteBookmarks(['https://example.com/bookmark1', 'https://example.com/bookmark2'], {
 *   skipConfirmation: true,
 *   onSuccess: (undo, count) => {
 *     console.log(`${count} bookmarks marked as deleted.`);
 *     // Optionally, provide a way to call undo()
 *   },
 *   onError: (error) => {
 *     console.error('Failed to mark bookmarks as deleted:', error);
 *   }
 * });
 * ```
 */
export async function batchDeleteBookmarks(
  bookmarkUrls: string | string[],
  options: {
    skipConfirmation?: boolean
    actionType?: DeleteActionType
    onSuccess?: (undoFn: (() => void) | undefined, deletedCount: number) => void
    onError?: (error: Error) => void
  } = {}
): Promise<{
  success: boolean
  // TODO: 不返回 undoFunction，使用 commandManager.undo() 全局控制撤销功能
  undo?: () => Promise<void>
  deletedCount: number
  error?: Error
}> {
  const urlsArray = Array.isArray(bookmarkUrls) ? bookmarkUrls : [bookmarkUrls]
  const {
    skipConfirmation = false,
    actionType = 'DELETE',
    onSuccess,
    onError,
  } = options

  if (urlsArray.length === 0) {
    onSuccess?.(undefined, 0)
    return { success: true, deletedCount: 0 }
  }

  if (!skipConfirmation) {
    const confirmMessage =
      urlsArray.length === 1
        ? 'Are you sure you want to delete this bookmark?'
        : `Are you sure you want to delete these ${urlsArray.length} bookmarks?`
    // eslint-disable-next-line no-alert
    if (!confirm(confirmMessage)) {
      return { success: false, deletedCount: 0 }
    }
  }

  try {
    const addTagCommand = new AddTagCommand(
      urlsArray,
      DELETED_BOOKMARK_TAG,
      actionType
    )
    await commandManager.executeCommand(addTagCommand)
    const executionResult = addTagCommand.getExecutionResult()

    if (executionResult?.deletedCount === 0) {
      onSuccess?.(undefined, 0)
      return { success: true, deletedCount: 0 }
    }

    let undoExecuted = false
    const undoFunction = async () => {
      if (undoExecuted) {
        return
      }

      await commandManager.undo()

      undoExecuted = true
    }

    const deletedCount = executionResult?.deletedCount || 0
    onSuccess?.(undoFunction, deletedCount)
    return { success: true, undo: undoFunction, deletedCount }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error))
    onError?.(err)
    console.error(`Error occurred while marking bookmarks as deleted:`, err)
    return {
      success: false,
      deletedCount: 0,
      error: err,
    }
  }
}

export async function handleBookmarkDelete(href: string) {
  const result = await batchDeleteBookmarks(href)
  console.log('handleBookmarkDelete', result)
  if (result.error || !result.success) {
    // eslint-disable-next-line no-alert
    window.alert(
      result.error?.message ||
        '删除失败。若书签带有较大的封面图，请重试；仍失败时请清理部分封面后删除。'
    )
    return
  }
  if (result.undo) {
    // Show undo button
    // TODO: Show undo button
  }
}

export function handleBookmarkEdit(href: string) {
  const event = new CustomEvent('editBookmark', {
    detail: { href },
    bubbles: true,
  })
  globalThis.dispatchEvent(event)
}

const COVER_REFRESH_HASH = 'utags-refresh-cover'
const COVER_REFRESH_QUERY = 'utags_refresh_cover'
const COVER_REFRESH_MESSAGE_TYPE = 'utags-cover-refreshed'
const COVER_REFRESH_SOURCE = 'utags-ext-post-cover'
const COVER_REFRESH_CHANNEL = 'utags_cover_refresh_channel'

let coverRefreshListenerInstalled = false

function normalizeCoverMatchKey(key: string): string {
  try {
    const url = new URL(key)
    url.hash = ''
    url.search = ''
    url.username = ''
    url.password = ''
    url.hostname = url.hostname.replace(/^www\./, '').toLowerCase()
    if (url.hostname === 'threads.net') url.hostname = 'threads.com'
    if (url.hostname === 'twitter.com') url.hostname = 'x.com'
    if (url.hostname === 'm.weibo.cn' || url.hostname === 'weibo.cn') {
      url.hostname = 'weibo.com'
    }
    return url.href.replace(/\/$/, '')
  } catch {
    return key.split('#')[0]?.replace(/\/$/, '') || key
  }
}

function extractCoverPostId(key: string): string {
  const x = key.match(/\/status(?:es)?\/(\d+)/i)
  if (x) return `x:${x[1]}`
  const weiboDetail = key.match(/\/(?:detail|status)\/(\d+)/i)
  if (weiboDetail) return `weibo:${weiboDetail[1]}`
  const weiboMid = key.match(/weibo\.com\/(?:u\/)?(\d+)\/([A-Za-z0-9]+)/i)
  if (weiboMid) return `weibo-mid:${weiboMid[2].toLowerCase()}`
  const threads = key.match(/\/@[^/]+\/post\/([A-Za-z0-9_-]+)/i)
  if (threads) return `threads:${threads[1]}`
  const tumblr = key.match(/\/post\/(\d+)/i)
  if (tumblr) return `tumblr:${tumblr[1]}`
  return ''
}

function coverKeysLooselyMatch(a: string, b: string): boolean {
  const na = normalizeCoverMatchKey(a)
  const nb = normalizeCoverMatchKey(b)
  if (!na || !nb) return false
  if (na === nb) return true
  try {
    const ua = new URL(na)
    const ub = new URL(nb)
    const pathA = ua.pathname.replace(/\/$/, '')
    const pathB = ub.pathname.replace(/\/$/, '')
    if (pathA && pathA === pathB) return true
    const postA = pathA.match(/\/@[^/]+\/post\/([^/]+)/i)
    const postB = pathB.match(/\/@[^/]+\/post\/([^/]+)/i)
    if (postA && postB && postA[1].toLowerCase() === postB[1].toLowerCase()) {
      return true
    }
    const midA = pathA.match(/\/(?:u\/)?\d+\/([A-Za-z0-9]+)$/i)
    const midB = pathB.match(/\/(?:u\/)?\d+\/([A-Za-z0-9]+)$/i)
    if (midA && midB && midA[1].toLowerCase() === midB[1].toLowerCase()) {
      return true
    }
  } catch {
    // ignore
  }
  const idA = extractCoverPostId(na)
  const idB = extractCoverPostId(nb)
  return Boolean(idA && idB && idA === idB)
}

function findBookmarkKeyForCoverRefresh(
  candidates: Array<string | undefined>
): string {
  const store = get(bookmarks)
  const keys = Object.keys(store.data)
  for (const candidate of candidates) {
    if (!candidate) continue
    if (store.data[candidate] && !isMarkedAsDeleted(store.data[candidate])) {
      return candidate
    }
  }
  for (const candidate of candidates) {
    if (!candidate) continue
    for (const key of keys) {
      if (isMarkedAsDeleted(store.data[key])) continue
      if (coverKeysLooselyMatch(key, candidate)) return key
    }
  }
  return ''
}

function sanitizeCoverImageUrl(coverImage: string): string {
  if (!coverImage) return ''
  // Weibo covers must be data:; never accept bare sinaimg HTTP.
  if (coverImage.startsWith('data:')) return coverImage
  if (/sinaimg\.cn/i.test(coverImage)) return ''
  return coverImage
}

function applyRefreshedCover(
  href: string,
  coverImage: string,
  pageHref?: string
): boolean {
  if (!coverImage) return false
  const cleaned = sanitizeCoverImageUrl(coverImage)
  if (!cleaned) return false

  // Re-read immediately so concurrent tag edits are kept; cover-only patch.
  const store = get(bookmarks)
  const key = findBookmarkKeyForCoverRefresh([href, pageHref])
  if (!key) {
    console.warn('[utags] cover refresh: no matching bookmark', {
      href,
      pageHref,
      coverImage: cleaned.slice(0, 80),
    })
    return false
  }

  const latest = get(bookmarks)
  const entry = latest.data[key]
  if (!entry || isMarkedAsDeleted(entry)) return false

  const nextMeta = {
    ...entry.meta,
    coverImage: cleaned,
    // Cover-only: do not bump meta.updated (reserved for manual tag/title edits).
    updated2: Date.now(),
  }
  delete nextMeta.coverRefreshAt

  bookmarks.set({
    ...latest,
    data: {
      ...latest.data,
      [key]: {
        ...entry,
        tags: entry.tags,
        meta: nextMeta,
      },
    },
    meta: {
      ...latest.meta,
      updated: Date.now(),
    },
  })
  console.info('[utags] cover refresh applied', key, cleaned.slice(0, 80))
  return true
}

function handleCoverRefreshMessage(data: unknown): void {
  if (!data || typeof data !== 'object') return
  const message = data as {
    source?: string
    type?: string
    href?: string
    pageHref?: string
    hrefs?: string[]
    coverImage?: string
  }
  if (
    message.source !== COVER_REFRESH_SOURCE ||
    message.type !== COVER_REFRESH_MESSAGE_TYPE ||
    typeof message.coverImage !== 'string' ||
    !message.coverImage
  ) {
    return
  }
  const candidates = [
    message.href,
    message.pageHref,
    ...(Array.isArray(message.hrefs) ? message.hrefs : []),
  ]
  const key = findBookmarkKeyForCoverRefresh(candidates)
  if (!key) {
    console.warn('[utags] cover refresh message: no matching bookmark', candidates)
    return
  }
  applyRefreshedCover(key, message.coverImage)
}

/**
 * Listen for cover refresh results from utags-ext-post-cover.
 * Updates the in-memory store (and persisted localStorage) immediately.
 */
export function installCoverRefreshListener(): void {
  if (coverRefreshListenerInstalled || typeof window === 'undefined') return
  coverRefreshListenerInstalled = true

  // Direct hook for the userscript bridge (most reliable across TM sandbox).
  ;(window as Window & {
    __utagsApplyCoverRefresh?: (data: unknown) => void
  }).__utagsApplyCoverRefresh = handleCoverRefreshMessage

  window.addEventListener('message', (event) => {
    handleCoverRefreshMessage(event.data)
  })

  window.addEventListener('utags-cover-refreshed', ((event: CustomEvent) => {
    handleCoverRefreshMessage(event.detail)
  }) as EventListener)

  try {
    if (typeof BroadcastChannel === 'function') {
      const channel = new BroadcastChannel(COVER_REFRESH_CHANNEL)
      channel.addEventListener('message', (event) => {
        handleCoverRefreshMessage(event.data)
      })
    }
  } catch {
    // BroadcastChannel unavailable
  }
}

/**
 * Open the bookmark URL so post-cover can re-extract the cover.
 * Writes both UTags GM store and webapp localStorage; frontend updates live.
 */
export async function handleBookmarkCoverRefresh(
  href: string
): Promise<boolean> {
  installCoverRefreshListener()
  const store = get(bookmarks)
  const entry = store.data[href]
  if (!entry || isMarkedAsDeleted(entry)) {
    return false
  }

  // Do not clear coverImage here. Only mark a pending refresh.
  bookmarks.set({
    ...store,
    data: {
      ...store.data,
      [href]: {
        ...entry,
        meta: {
          ...entry.meta,
          coverRefreshAt: Date.now(),
        },
      },
    },
  })

  // Queue via userscript bridge first. Weibo often strips URL flags, so GM
  // pending task is the reliable force-refresh signal. Await so the weibo
  // tab does not win the race against GM.setValue.
  const queue = (
    window as Window & {
      __utagsQueueCoverRefresh?: (
        url: string
      ) => void | Promise<boolean | void>
    }
  ).__utagsQueueCoverRefresh
  if (typeof queue === 'function') {
    try {
      await queue(href)
    } catch {
      // ignore
    }
  } else {
    console.error(
      '[utags] post-cover bridge missing on this page. Enable utags-ext-post-cover.user.js for localhost/127.0.0.1 in Tampermonkey, then refresh.'
    )
    window.alert(
      '未检测到 post-cover 桥接脚本。\n请在 Tampermonkey 中启用 utags-ext-post-cover（允许 localhost），刷新本页后再双击。'
    )
    return false
  }

  try {
    const target = new URL(href)
    target.searchParams.set(COVER_REFRESH_QUERY, '1')
    target.hash = COVER_REFRESH_HASH
    window.open(target.href, '_blank')
  } catch {
    const base = href.split('#')[0]
    const joiner = base.includes('?') ? '&' : '?'
    window.open(
      `${base}${joiner}${COVER_REFRESH_QUERY}=1#${COVER_REFRESH_HASH}`,
      '_blank'
    )
  }

  return true
}

/**
 * Handle AI summary request for the bookmark
 * Opens a new window with the LinkSumm service to summarize the URL
 *
 * @param {string} url - The URL to summarize
 */

export function handleAISummary(url: string) {
  // Construct the LinkSumm URL with the target URL as a parameter
  const summaryUrl = `https://linksumm.aimerge.cc/?url=${encodeURIComponent(url)}`

  // Open the summary URL in a new window/tab
  window.open(summaryUrl, '_blank', 'noopener,noreferrer')
}

// TODO: add copy url action
// TODO: add show QR code action

export async function batchRestoreBookmarks(selectedBookmarkUrls: string[]) {
  return batchRemoveTagsFromBookmarks(selectedBookmarkUrls, [
    DELETED_BOOKMARK_TAG,
  ])
}
