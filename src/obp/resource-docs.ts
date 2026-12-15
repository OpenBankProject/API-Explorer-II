/*
 * Open Bank Project -  API Explorer II
 * Copyright (C) 2023-2024, TESOBE GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * Email: contact@tesobe.com
 * TESOBE GmbH
 * Osloerstrasse 16/17
 * Berlin 13359, Germany
 *
 *   This product includes software developed at
 *   TESOBE (http://www.tesobe.com/)
 *
 */

import { get, isServerUp, OBP_API_DEFAULT_RESOURCE_DOC_VERSION } from '../obp'
import { getOBPAPIVersions } from '../obp/api-version'
import { runWithConcurrency, updateLoadingInfoMessage } from './common-functions'
import { getDomainApiResourceDocs, isDomainApiVersion } from './domain-apis'
import {
  documentationCacheAgeMs,
  putDocumentationCache,
  scheduleDocumentationRefreshIfDue
} from './documentation-refresh'
import { RESOURCE_DOCS_API_VERSION } from '../shared-constants'

const RESOURCE_DOCS_CONCURRENCY = 5
// A deep link to an operation missing from the cache may refresh sooner than the usual minimum
// age (see documentation-refresh.ts), but not on every load, so a bad link reloaded repeatedly cannot
// hammer OBP-API.
export const MISSING_OPERATION_REFRESH_INTERVAL_MS = 5 * 60 * 1000

// Get Resource Docs
export async function getOBPResourceDocs(apiStandardAndVersion: string): Promise<any> {
  const logMessage = `Loading API ${apiStandardAndVersion}`
  console.log(logMessage)
  updateLoadingInfoMessage(logMessage)
  const path = `/obp/${RESOURCE_DOCS_API_VERSION}/resource-docs/${apiStandardAndVersion}/obp`
  try {
    return await get(path)
  } catch (error: any) {
    console.error(`Failed to load resource docs for ${apiStandardAndVersion}`)
    console.error(`  URL: ${path}`)
    console.error(`  Status: ${error.status || 'unknown'}`)
    console.error(`  Error: ${error.message || JSON.stringify(error)}`)
    throw error
  }
}

export async function getOBPDynamicResourceDocs(apiStandardAndVersion: string): Promise<any> {
  const logMessage = `Loading Dynamic Docs for ${apiStandardAndVersion}`
  console.log(logMessage)
  updateLoadingInfoMessage(logMessage)
  const path = `/obp/${RESOURCE_DOCS_API_VERSION}/resource-docs/${apiStandardAndVersion}/obp?content=dynamic`
  try {
    return await get(path)
  } catch (error: any) {
    console.error(`Failed to load dynamic resource docs for ${apiStandardAndVersion}`)
    console.error(`  URL: ${path}`)
    console.error(`  Status: ${error.status || 'unknown'}`)
    console.error(`  Error: ${error.message || JSON.stringify(error)}`)
    throw error
  }
}

// The pseudo version whose docs cacheDoc fetches with ?content=dynamic, i.e. every Dynamic Entity,
// Dynamic Endpoint and Dynamic Resource Doc.
export const DYNAMIC_DOCS_VERSION = 'OBPdynamic-entity'

// The namespace OBP-API files system level dynamic docs under, rather than under a bank.
export const SYSTEM_NAMESPACE = 'SYS'

// How the API Explorer page narrows a version's docs: ?content= (static, dynamic, or all) and, for
// dynamic docs only, ?bank_id= (a bank id, or SYS).
export interface ResourceDocsFilter {
  content?: string
  bankId?: string
}

export function resourceDocsFilterFromQuery(query: any): ResourceDocsFilter {
  const content = typeof query?.content === 'string' ? query.content : undefined
  const bankId = typeof query?.bank_id === 'string' && query.bank_id ? query.bank_id : undefined
  return { content, bankId: content === 'dynamic' ? bankId : undefined }
}

// The query params that carry a filter onto a link; undefined params are left out of the URL.
export function resourceDocsFilterQuery(filter: ResourceDocsFilter): Record<string, string | undefined> {
  return { content: filter.content, bank_id: filter.bankId }
}

// The bank a dynamic doc belongs to. Bank level dynamic docs live under /banks/BANK_ID/, and so
// do system level ones (as /banks/SYS/) except some that have no bank in their URL at all, which
// OBP-API also treats as system level.
export function dynamicDocBankId(doc: any): string {
  const match = (doc.request_url || '').match(/^\/banks\/([^/]+)/)
  return match ? match[1] : SYSTEM_NAMESPACE
}

// A version's resource docs, narrowed by filter. A versioned listing already includes the dynamic
// docs, at that version's URLs, so they are picked out by implementing function: those names are
// the same in every version, unlike operation ids.
export function getVersionResourceDocs(
  apiStandardAndVersion: string,
  docs: any,
  filter: ResourceDocsFilter = {}
): any[] {
  const { content, bankId } = filter
  const versionDocs = docs?.[apiStandardAndVersion]?.resource_docs || []
  // A Domain API's docs are all of one space and at its own paths, so the filters do not apply.
  if (isDomainApiVersion(apiStandardAndVersion)) return versionDocs
  if (content !== 'dynamic' && content !== 'static') return versionDocs
  let filtered: any[]
  if (apiStandardAndVersion === DYNAMIC_DOCS_VERSION) {
    filtered = content === 'dynamic' ? versionDocs : []
  } else {
    const dynamicDocs = docs?.[DYNAMIC_DOCS_VERSION]?.resource_docs
    if (!dynamicDocs) {
      console.warn(`No ${DYNAMIC_DOCS_VERSION} docs cached, cannot filter by content=${content}`)
      return content === 'dynamic' ? [] : versionDocs
    }
    const dynamicFunctions = new Set(dynamicDocs.map((doc: any) => doc.implemented_by?.function))
    filtered = versionDocs.filter(
      (doc: any) => dynamicFunctions.has(doc.implemented_by?.function) === (content === 'dynamic')
    )
  }
  return content === 'dynamic' && bankId
    ? filtered.filter((doc: any) => dynamicDocBankId(doc) === bankId)
    : filtered
}

// How a tag is shown, not what it is: OBP-API prefixes dynamic entity tags with "_" (more than one
// if needed to avoid a clash) and suffixes bank level ones with "(BANK_ID)", e.g.
// _User_certification_scheme_relationship(ogcr). Those are shown in Proper Case, as
// "User Certification Scheme Relationship (ogcr)", and without the bank suffix when the docs are
// already narrowed to that bank. Other tags are shown as they are.
export function tagDisplayName(tag: string, bankId?: string): string {
  const entityTag = tag.match(/^_+(.+?)(?:\(([^()]+)\))?$/)
  if (!entityTag) return tag
  const [, entityName, tagBankId] = entityTag
  const name = properCase(entityName)
  return tagBankId && tagBankId !== bankId ? `${name} (${tagBankId})` : name
}

// "user_certification_scheme_relationship" -> "User Certification Scheme Relationship"
function properCase(name: string): string {
  const words = name
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
  return words.length > 0 ? words.join(' ') : name
}

// How a doc's summary is shown, not what it is: OBP-API names the entity in dynamic entity
// summaries as it was defined, e.g. "Get activity_media List", which is shown in Proper Case as
// "Get Activity Media List". Other summaries are shown as they are.
export function summaryDisplayName(doc: any): string {
  const summary = (doc?.summary || '').trim()
  if (!doc?.implemented_by?.function?.startsWith('dynamicEntity_')) return summary
  const match = summary.match(/^(Create new|Delete|Get|Partially update|Update)( My| Public)? (\S+)( by id| List)?$/)
  if (!match) return summary
  const [, action, scope = '', entityName, suffix = ''] = match
  return `${action}${scope} ${properCase(entityName)}${suffix}`
}

// Orders tags by how they are shown.
export function byTagDisplayName(bankId?: string): (a: string, b: string) => number {
  return (a, b) => {
    const [x, y] = [tagDisplayName(a, bankId), tagDisplayName(b, bankId)]
    return x < y ? -1 : x > y ? 1 : 0
  }
}

// The namespaces of a version's dynamic docs, SYS first and then the banks in order.
export function getDynamicNamespaces(apiStandardAndVersion: string, docs: any): string[] {
  const bankIds = new Set(
    getVersionResourceDocs(apiStandardAndVersion, docs, { content: 'dynamic' }).map(dynamicDocBankId)
  )
  const banks = [...bankIds].filter((bankId) => bankId !== SYSTEM_NAMESPACE).sort((a, b) => a.localeCompare(b))
  return bankIds.has(SYSTEM_NAMESPACE) ? [SYSTEM_NAMESPACE, ...banks] : banks
}

export function getFilteredGroupedResourceDocs(
  apiStandardAndVersion: string,
  tags: any,
  docs: any,
  filter?: ResourceDocsFilter
): Promise<any> {
  console.log(docs)
  if (
    apiStandardAndVersion === undefined ||
    docs === undefined ||
    docs[apiStandardAndVersion] === undefined
  )
    return Promise.resolve<any>({})
  let list = tags.split(',')
  return getVersionResourceDocs(apiStandardAndVersion, docs, filter)
    .filter((subArray: any) => subArray.tags.some((value: string) => list.includes(value))) // Filter by tags
    .reduce((values: any, doc: any) => {
      const tag = doc.tags[0] // Group by the first tag at resorce doc
      ;(values[tag] = values[tag] || []).push(doc)
      return values
    }, {})
}

export function getGroupedResourceDocs(
  apiStandardAndVersion: string,
  docs: any,
  filter?: ResourceDocsFilter
): Promise<any> {
  if (apiStandardAndVersion === undefined || docs === undefined) return Promise.resolve<any>({})

  // Check if the specific version exists in docs
  if (!docs[apiStandardAndVersion] || !docs[apiStandardAndVersion].resource_docs) {
    console.warn(`No resource_docs found for ${apiStandardAndVersion}`)
    return Promise.resolve<any>({})
  }

  return getVersionResourceDocs(apiStandardAndVersion, docs, filter).reduce((values: any, doc: any) => {
    const tag = doc.tags[0] // Group by the first tag at resorce doc
    ;(values[tag] = values[tag] || []).push(doc)
    return values
  }, {})
}

export function getOperationDetails(version: string, operation_id: string, docs: any): any {
  if (!docs || !docs[version] || !docs[version].resource_docs) {
    console.warn(`No resource_docs found for version ${version}`)
    return undefined
  }
  return docs[version].resource_docs.filter((doc: any) => doc.operation_id === operation_id)[0]
}

async function getCachedMapping(cacheStorageOfResourceDocs: any): Promise<any> {
  try {
    const response = await cacheStorageOfResourceDocs.match('/')
    return response ? await response.json() : {}
  } catch {
    return {}
  }
}

export async function cacheDoc(cacheStorageOfResourceDocs: any): Promise<any> {
  try {
    const apiVersions = await getOBPAPIVersions()
    if (
      !apiVersions ||
      !apiVersions.scanned_api_versions ||
      !Array.isArray(apiVersions.scanned_api_versions)
    ) {
      console.warn('API versions response is invalid or user not authenticated, skipping cache')
      return {}
    }
    const scannedAPIVersions = apiVersions.scanned_api_versions
    // Filter to only include active versions
    const activeVersions = scannedAPIVersions.filter((version: any) => version.is_active === true)
    console.log(
      `[CACHE] Found ${scannedAPIVersions.length} total versions, ${activeVersions.length} are active`
    )
    const resourceDocsMapping: any = {}
    const total = activeVersions.length
    let completed = 0
    let failed = 0

    const cacheOneVersion = async ({ api_standard, api_short_version }: any): Promise<void> => {
      if (api_standard) {
        // we need this to cache the dynamic entities resource doc
        const isDynamicEntity = api_short_version === 'dynamic-entity'
        const version = `${api_standard.toUpperCase()}${api_short_version}`
        const kind = isDynamicEntity ? 'dynamic resource docs' : 'resource docs'
        try {
          console.log(`[CACHE] Attempting to load ${kind} for: ${version}`)
          const resourceDocs = isDynamicEntity
            ? await getOBPDynamicResourceDocs(version)
            : await getOBPResourceDocs(version)
          if (version && Object.keys(resourceDocs).includes('resource_docs')) {
            resourceDocsMapping[version] = resourceDocs
            console.log(`[CACHE] Successfully cached ${kind} for: ${version}`)
          } else {
            failed++
            console.warn(`[CACHE] WARNING: Response for ${version} missing 'resource_docs' field`)
          }
        } catch (error: any) {
          failed++
          console.warn(
            `[CACHE] WARNING: Skipping ${isDynamicEntity ? 'dynamic endpoint' : 'API version'} ${api_standard}${api_short_version}:`
          )
          console.warn(`   API Version: ${api_short_version}`)
          console.warn(`   API Standard: ${api_standard}`)
          console.warn(`   Constructed version string: ${version}`)
          console.warn(`   Error status: ${error.status || 'unknown'}`)
          console.warn(`   Error message: ${error.message || 'No message'}`)
          if (isDynamicEntity) {
            if (error.status === 500) {
              console.warn(
                `   NOTE: This likely means the OBP-API server doesn't have this feature enabled`
              )
            }
          } else if (error.status === 400) {
            console.warn(`   NOTE: This API version is not enabled on the OBP-API server`)
            console.warn(`   NOTE: Check your OBP-API server configuration for available versions`)
          } else if (error.status === 500) {
            console.warn(`   NOTE: This API version may not be available on the OBP-API server`)
          } else if (error.status === 404) {
            console.warn(`   NOTE: This endpoint was not found on the OBP-API server`)
          }
        }
      }
      completed++
      updateLoadingInfoMessage(`Loading APIs ${completed}/${total}`)
    }

    await runWithConcurrency(activeVersions, RESOURCE_DOCS_CONCURRENCY, cacheOneVersion)

    // The publicly discoverable Domain APIs, each as a pseudo version of its own.
    try {
      Object.assign(resourceDocsMapping, await getDomainApiResourceDocs())
    } catch (error: any) {
      console.warn('[CACHE] WARNING: Could not load the Domain APIs:', error?.message || error)
    }

    // Keep the previous copy of any active version that failed this time rather than drop it. The
    // entry is still marked incomplete (failed > 0), so the failed versions are retried sooner.
    const previousMapping = await getCachedMapping(cacheStorageOfResourceDocs)
    for (const { api_standard, api_short_version } of activeVersions) {
      const version = `${api_standard?.toUpperCase()}${api_short_version}`
      if (!resourceDocsMapping[version] && previousMapping[version]) {
        console.warn(`[CACHE] Keeping previously cached docs for ${version}`)
        resourceDocsMapping[version] = previousMapping[version]
      }
    }

    await putDocumentationCache(cacheStorageOfResourceDocs, resourceDocsMapping, failed === 0, 'resource docs')
    return resourceDocsMapping
  } catch (error) {
    console.error('Failed to cache resource docs:', error)
    console.warn('Returning empty cache - user may need to login')
    return {}
  }
}

async function getCacheDoc(cacheStorageOfResourceDocs: any): Promise<any> {
  return await cacheDoc(cacheStorageOfResourceDocs)
}

// The operation a deep link asks for, e.g. /resource-docs/OBPv7.0.0?operationid=... or
// /operationid/OBPv7.0.0-getBanks?version=OBPv7.0.0 (see router/index.ts).
export function getRequestedOperation(
  pathname: string,
  search: string
): { version: string; operationId: string } | undefined {
  const query = new URLSearchParams(search)
  const byOperationId = pathname.match(/^\/operationid\/([^/]+)\/?$/)
  if (byOperationId) {
    return {
      version: query.get('version') || OBP_API_DEFAULT_RESOURCE_DOC_VERSION,
      operationId: decodeURIComponent(byOperationId[1])
    }
  }
  const byResourceDocs = pathname.match(/^\/resource-docs(?:\/([^/]+))?\/?$/)
  const operationId = query.get('operationid')
  if (byResourceDocs && operationId) {
    return {
      version: byResourceDocs[1]
        ? decodeURIComponent(byResourceDocs[1])
        : OBP_API_DEFAULT_RESOURCE_DOC_VERSION,
      operationId
    }
  }
  return undefined
}

export async function cache(
  cachedStorage: any,
  cachedResponse: any,
  worker: any,
  requestedOperation?: { version: string; operationId: string }
): Promise<any> {
  try {
    let resourceDocs = await cachedResponse.json()
    const cacheAge = documentationCacheAgeMs(cachedResponse)
    if (
      requestedOperation &&
      !getOperationDetails(
        requestedOperation.version,
        requestedOperation.operationId,
        resourceDocs
      ) &&
      (cacheAge === undefined || cacheAge >= MISSING_OPERATION_REFRESH_INTERVAL_MS)
    ) {
      // A deep link to an endpoint added since the cache was written would otherwise render
      // blank until the background refresh lands and the user reloads, so refresh now instead.
      console.log(
        `[CACHE] ${requestedOperation.operationId} not in cached ${requestedOperation.version} docs, refreshing before render`
      )
      const freshDocs = await getCacheDoc(cachedStorage)
      if (freshDocs && Object.keys(freshDocs).length > 0) {
        resourceDocs = freshDocs
      } else {
        console.warn('[CACHE] Refresh returned no docs, keeping the cached copy')
      }
    } else {
      // Legacy cache entries have no timestamp and refresh once after this successful read.
      scheduleDocumentationRefreshIfDue(cachedResponse, worker, 'update-resource-docs')
    }
    console.log(
      '[CACHE] Loaded cached resource docs, available versions:',
      Object.keys(resourceDocs)
    )

    // Check if the default version exists
    if (!resourceDocs[OBP_API_DEFAULT_RESOURCE_DOC_VERSION]) {
      console.warn(
        `[CACHE] Default version ${OBP_API_DEFAULT_RESOURCE_DOC_VERSION} not found in cache`
      )
      console.warn('[CACHE] Available versions:', Object.keys(resourceDocs))
      // Try to use the first available version
      const availableVersions = Object.keys(resourceDocs)
      if (availableVersions.length > 0) {
        console.log(`[CACHE] Using first available version: ${availableVersions[0]}`)
      }
    }

    const groupedResourceDocs = getGroupedResourceDocs(
      OBP_API_DEFAULT_RESOURCE_DOC_VERSION,
      resourceDocs
    )
    return { resourceDocs, groupedDocs: groupedResourceDocs }
  } catch (error) {
    console.warn('No resource docs cache or malformed cache.')
    console.log('Caching resource docs...')
    const isServerActive = await isServerUp()
    if (!isServerActive) throw new Error('API Server is not responding.')
    const resourceDocs = await getCacheDoc(cachedStorage)
    console.log(
      '[CACHE] Newly cached resource docs, available versions:',
      Object.keys(resourceDocs)
    )

    // Check if we got any docs back
    if (!resourceDocs || Object.keys(resourceDocs).length === 0) {
      console.error('[CACHE] No resource docs were cached - API may have returned empty data')
      throw new Error(
        'No resource documentation available. API may be misconfigured or authentication required.'
      )
    }

    // Check if the default version exists
    if (!resourceDocs[OBP_API_DEFAULT_RESOURCE_DOC_VERSION]) {
      console.warn(
        `[CACHE] Default version ${OBP_API_DEFAULT_RESOURCE_DOC_VERSION} not found after caching`
      )
      console.warn('[CACHE] Available versions:', Object.keys(resourceDocs))
    }

    const groupedDocs = getGroupedResourceDocs(OBP_API_DEFAULT_RESOURCE_DOC_VERSION, resourceDocs)
    return { resourceDocs, groupedDocs }
  }
}
