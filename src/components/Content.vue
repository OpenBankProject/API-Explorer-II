<!--
  - Open Bank Project -  API Explorer II
  - Copyright (C) 2023-2024, TESOBE GmbH
  -
  - This program is free software: you can redistribute it and/or modify
  - it under the terms of the GNU Affero General Public License as published by
  - the Free Software Foundation, either version 3 of the License, or
  - (at your option) any later version.
  -
  - This program is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU Affero General Public License for more details.
  -
  - You should have received a copy of the GNU Affero General Public License
  - along with this program.  If not, see <http://www.gnu.org/licenses/>.
  -
  - Email: contact@tesobe.com
  - TESOBE GmbH
  - Osloerstrasse 16/17
  - Berlin 13359, Germany
  -
  -   This product includes software developed at
  -   TESOBE (http://www.tesobe.com/)
  -
  -->

<script setup lang="ts">
import { obpMyCollectionsEndpointKey, obpResourceDocsKey } from '@/obp/keys'
import { ArrowLeftBold, ArrowRightBold } from '@element-plus/icons-vue'
import { ElNotification } from 'element-plus'
import { inject, onMounted, provide, ref } from 'vue'
import { onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import {
OBP_API_DEFAULT_RESOURCE_DOC_VERSION,
createMyAPICollection,
createMyAPICollectionEndpoint,
deleteMyAPICollectionEndpoint,
getCurrentUser
} from '../obp'
import {
  getOperationDetails,
  getVersionResourceDocs,
  resourceDocsFilterFromQuery,
  resourceDocsFilterQuery,
  tagDisplayName,
  byTagDisplayName,
  summaryDisplayName,
  type ResourceDocsFilter
} from '../obp/resource-docs'
import { SUMMARY_PAGER_LINKS_COLOR as summaryPagerLinksColorSetting } from '../obp/style-setting'
import { domainApiOf, isFilterTag, tagBankId, type DomainApi } from '../obp/domain-apis'
import { escapeHtml } from '../obp/common-functions'
import { safeHtml } from '../obp/safe-html'
import { initializeAPICollections, setTabActive } from './SearchNav.vue'

const route = useRoute()
const router = useRouter()
const obpVersion = OBP_API_DEFAULT_RESOURCE_DOC_VERSION
const description = ref('')
const summary = ref('')
const tags = ref<string[]>([])
const allTags = ref<string[]>([])
const resourceDocs = inject(obpResourceDocsKey)
const displayPrev = ref(false)
const displayNext = ref(false)
const prev = ref({ id: 'prev' })
const next = ref({ id: 'next' })
const favoriteButtonStyle = ref('favorite favoriteButton')
const summaryPagerLinksColor = ref(summaryPagerLinksColorSetting)
const showPlaceholder = ref(false)
const placeholderTitle = ref('')
const placeholderSubtitle = ref('')
const domainApi = ref<DomainApi | undefined>()
let routeId = ''
let version = obpVersion
let filter: ResourceDocsFilter = {}
let isFavorite = false
let apiCollectionsEndpoint = inject(obpMyCollectionsEndpointKey)!

const setOperationDetails = (id: string, version: string): void => {
  const operation = getOperationDetails(version, id, resourceDocs)
  console.log('Operation details:', operation)
  console.log('Tags from operation:', operation?.tags)
  description.value = safeHtml(operation?.description)
  summary.value = summaryDisplayName(operation)
  tags.value = operation?.tags || []
  console.log('Tags ref value:', tags.value)
  updateHeaderTags(tags.value)
}

const updateHeaderTags = (tagsList: string[]) => {
  const element = document.getElementById('selected-endpoint-tags')
  if (element) {
    if (tagsList.length > 0) {
      const tagsHTML = tagsList.map(tag =>
        `<a class="tag-link" data-tag="${escapeHtml(tag)}" href="#">${escapeHtml(tagDisplayName(tag, namingBankId()))}</a>`
      ).join(', ')
      element.innerHTML = `Tags: ${tagsHTML}`

      // Add click handlers to the tags
      element.querySelectorAll('.tag-link').forEach((tagElement) => {
        tagElement.addEventListener('click', (e) => {
          e.preventDefault()
          const tag = (e.target as HTMLElement).getAttribute('data-tag')
          if (tag) {
            filterByTag(tag)
          }
        })
      })
    } else {
      element.innerHTML = ''
    }
  }
}

const clearHeaderTags = () => {
  const element = document.getElementById('selected-endpoint-tags')
  if (element) {
    element.innerHTML = ''
  }
}

const filterByTag = (tag: string) => {
  router.push({
    name: 'api',
    params: { version: version },
    query: { tags: tag, ...resourceDocsFilterQuery(filter) }
  })
}

const clearTagFilter = () => {
  router.push({
    name: 'api',
    params: { version: version },
    query: resourceDocsFilterQuery(filter)
  })
}

const setPager = (id: string): void => {
  const target = document.getElementById(id)?.parentElement
  if (target) {
    const prevElement = target.previousSibling
    const nextElement = target.nextSibling
    const active = document.querySelector('.active-api-router-tab')
    if (active) active.classList.remove('active-api-router-tab')
    target.classList.add('active-api-router-tab')
    if (prevElement.className && prevElement.className.startsWith('api-router-tab')) {
      const prevItem = prevElement.children.item(0)
      prev.value['title'] = prevItem.text
      prev.value['id'] = prevItem.id
      prev.value['version'] = version
      displayPrev.value = true
    } else {
      displayPrev.value = false
    }
    if (nextElement.className && nextElement.className.startsWith('api-router-tab')) {
      const nextItem = nextElement.children.item(0)
      next.value['title'] = nextItem.text
      next.value['id'] = nextItem.id
      next.value['version'] = version
      displayNext.value = true
    } else {
      displayNext.value = false
    }
  }
}

const tagFavoriteButton = async (routeId: string): void => {
  favoriteButtonStyle.value = 'favorite favoriteButton'
  if (apiCollectionsEndpoint) {
    isFavorite = apiCollectionsEndpoint.includes(routeId)
    if (isFavorite) {
      favoriteButtonStyle.value = 'favorite activeFavoriteButton'
      isFavorite = true
    }
  }
}

const createDeleteFavorite = async (): void => {
  const currentUser = await getCurrentUser()
  if (!Object.keys(currentUser).includes('username')) {
    showNotification('User not logged in.', 'error')
    return
  }
  if (!apiCollectionsEndpoint) {
    // the collection must exist before an endpoint is added to it
    await createMyAPICollection()
    apiCollectionsEndpoint = []
  }
  if (isFavorite) { // Add the API endpoint to favorite
    const response = await deleteMyAPICollectionEndpoint(routeId)
    favoriteButtonStyle.value = 'favorite favoriteButton'
    if (response) { // Success response returns <empty string>
      showNotification(response, 'error')
    }
    isFavorite = false
    apiCollectionsEndpoint = apiCollectionsEndpoint.filter((api) => api != routeId)
  } else { // Remove the API endpoint from favorite
    const response = await createMyAPICollectionEndpoint(routeId)
    favoriteButtonStyle.value = 'favorite activeFavoriteButton'
    isFavorite = true
    apiCollectionsEndpoint.push(routeId)
  }
  provide(obpMyCollectionsEndpointKey, apiCollectionsEndpoint)
  await initializeAPICollections()
  setTabActive(routeId)
}

const showNotification = (message: string, type: string): void => {
  ElNotification({
    duration: 5500,
    message,
    type
  })
}

// The bank whose suffix tags are shown without
const namingBankId = () => tagBankId(version, resourceDocs, filter.bankId)

const getAllTags = (version: string) => {
  const docs = getVersionResourceDocs(version, resourceDocs, filter)
  const tagSet = new Set<string>()
  docs.forEach((doc: any) => {
    if (doc.tags && Array.isArray(doc.tags)) {
      doc.tags.forEach((tag: string) => tagSet.add(tag))
    }
  })
  return Array.from(tagSet)
    .filter((tag) => isFilterTag(tag, version))
    .sort(byTagDisplayName(namingBankId()))
}

// Says what the version overview is showing: which docs (static, dynamic, or all), from which
// namespace, and with which tags, as the ?content=, ?bank_id= and ?tags= query params ask.
const describePlaceholder = (tags: string | undefined) => {
  const { content, bankId } = filter
  const tagList = tags && tags !== 'NONE' ? tags.split(',') : []
  const docs = getVersionResourceDocs(version, resourceDocs, filter).filter(
    (doc: any) => tagList.length === 0 || doc.tags?.some((tag: string) => tagList.includes(tag))
  )

  // A Domain API by its title and description, with how many endpoints show
  domainApi.value = domainApiOf(version, resourceDocs)
  if (domainApi.value) {
    placeholderTitle.value = `${domainApi.value.title} (${docs.length})`
    placeholderSubtitle.value = domainApi.value.description
    return
  }

  // The version, the namespace if one is picked, and how many endpoints show, e.g. OBPv7.0.0 SYS (457)
  placeholderTitle.value = `${version}${bankId ? ` ${bankId}` : ''} (${docs.length})`
  placeholderSubtitle.value =
    content === 'dynamic'
      ? 'Dynamic API Documentation (Dynamic Entities, Dynamic Endpoints and Dynamic Resource Docs)'
      : content === 'static'
        ? 'Static API Documentation (built into OBP-API)'
        : 'API Documentation (static and dynamic)'
}

onMounted(async () => {
  routeId = route.query.operationid
  version = route.params.version ? route.params.version : obpVersion
  filter = resourceDocsFilterFromQuery(route.query)

  if (!routeId) {
    // No operation selected, show placeholder
    showPlaceholder.value = true
    describePlaceholder(route.query.tags as string | undefined)
    allTags.value = getAllTags(version)
    clearHeaderTags()
  } else {
    showPlaceholder.value = false
    setOperationDetails(routeId, version)
    setPager(routeId)
    await tagFavoriteButton(routeId)
  }
})
onBeforeRouteUpdate(async (to) => {
  routeId = to.query.operationid
  version = to.params.version ? to.params.version : obpVersion
  filter = resourceDocsFilterFromQuery(to.query)

  if (!routeId) {
    // Version changed but no endpoint selected
    showPlaceholder.value = true
    describePlaceholder(to.query.tags as string | undefined)
    allTags.value = getAllTags(version)
    clearHeaderTags()
  } else {
    showPlaceholder.value = false
    setOperationDetails(routeId, version)
    setPager(routeId)
    await tagFavoriteButton(routeId)
  }
})
</script>

<template>
  <main>
    <el-container>
      <el-main>
        <div v-if="showPlaceholder" class="placeholder-message">
          <div class="version-header">
            <h1>{{ placeholderTitle }}</h1>
            <p class="version-subtitle">{{ placeholderSubtitle }}</p>
            <dl v-if="domainApi" class="domain-api-facts">
              <dt>Base URL</dt>
              <dd><code>{{ domainApi.url }}</code></dd>
              <dt>Version</dt>
              <dd>{{ domainApi.version }}</dd>
              <template v-if="domainApi.openapi_url">
                <dt>OpenAPI</dt>
                <dd><a :href="domainApi.openapi_url" target="_blank" rel="noopener">{{ domainApi.openapi_url }}</a></dd>
              </template>
            </dl>
          </div>
          <p class="version-instructions">Please click an endpoint on the left or browse by tags below.</p>

          <div v-if="allTags.length > 0" class="placeholder-tags">
            <h3>Filter by Tag:</h3>
            <div class="tags-grid">
              <a
                class="tag-link tag-link-all"
                :class="{ 'tag-link-active': route.query.tags === undefined || route.query.tags === 'NONE' }"
                @click.prevent="clearTagFilter()"
              >
                All
              </a>
              <a
                v-for="tag in allTags"
                :key="tag"
                class="tag-link"
                :class="{ 'tag-link-active': route.query.tags === tag }"
                @click.prevent="filterByTag(tag)"
              >
                {{ tagDisplayName(tag, namingBankId()) }}
              </a>
            </div>
          </div>
        </div>
        <div v-else>
          <el-row>
            <el-col :span="22">
              <span>{{ summary }}</span>
            </el-col>
            <el-col :span="2">
              <!-- a real button, so it works from the keyboard and with screen readers -->
              <button
                type="button"
                :class="favoriteButtonStyle"
                aria-label="Favorite"
                :aria-pressed="favoriteButtonStyle.includes('activeFavoriteButton')"
                @click="createDeleteFavorite()"
              >★</button>
              <!--<el-button text>★</el-button>-->
            </el-col>
          </el-row>
          <div v-html="description" class="content"></div>
          <div class="tags-section">
            <span class="tags-label">Tags:</span>
            <a
              v-if="route.query.tags"
              class="tag-link tag-link-all"
              @click.prevent="clearTagFilter()"
            >
              All
            </a>
            <a
              v-for="tag in tags"
              :key="tag"
              class="tag-link"
              :class="{ 'tag-link-active': route.query.tags === tag }"
              @click.prevent="filterByTag(tag)"
            >
              {{ tagDisplayName(tag, namingBankId()) }}
            </a>
            <span v-if="tags.length === 0" style="color: var(--el-text-color-secondary); font-size: 12px;">No tags available</span>
          </div>
        </div>
      </el-main>
      <el-footer class="footer" v-if="!showPlaceholder">
        <el-divider class="divider" />
        <el-row>
          <el-col :span="12" class="pager-left">
            <el-icon v-if="displayPrev">
              <ArrowLeftBold />
            </el-icon>
            <RouterLink v-if="displayPrev" class="pager-router-link" :title="prev.title"
              :to="{ name: 'api', params: { version: prev.version }, query: { operationid: prev.id, ...resourceDocsFilterQuery(filter) } }">{{ prev.title }}
            </RouterLink>
          </el-col>
          <el-col :span="12" class="pager-right">
            <RouterLink v-if="displayNext" class="pager-router-link" :title="next.title"
              :to="{ name: 'api', params: { version: next.version }, query: { operationid: next.id, ...resourceDocsFilterQuery(filter) } }">{{ next.title }}
            </RouterLink>
            <el-icon v-if="displayNext">
              <ArrowRightBold />
            </el-icon>
          </el-col>
        </el-row>
      </el-footer>
    </el-container>
  </main>
</template>

<style scoped>
main {
  margin: 25px;
  color: var(--obp-text-strong);
  font-family: 'Roboto', sans-serif;
}

span {
  font-size: 28px;
}

.tags-section {
  margin: 15px 0;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.tags-label {
  font-size: 14px !important;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.tag-link {
  display: inline-block;
  padding: 4px 12px;
  font-size: 12px !important;
  color: var(--el-color-primary);
  background-color: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-8);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s ease;
  text-decoration: none;
}

.tag-link-all {
  background-color: var(--el-color-success);
  border-color: var(--el-color-success-light-5);
  color: white;
  font-weight: 600;
}

.tag-link-active {
  background-color: var(--el-color-primary);
  color: white;
  border-color: var(--el-color-primary);
  font-weight: 600;
}

.tag-link-all.tag-link-active {
  background-color: var(--el-color-success);
  border-color: var(--el-color-success);
}

.placeholder-message {
  padding: 0;
  color: var(--el-text-color-regular);
}

.version-header {
  padding: 20px 0;
  border-bottom: 2px solid var(--el-border-color-light);
  margin-bottom: 20px;
}

.version-header h1 {
  font-size: 1.75rem;
  font-weight: 600;
  color: var(--el-text-color-primary);
  margin: 0 0 0.5rem 0;
  word-wrap: break-word;
  overflow-wrap: break-word;
}

.version-subtitle {
  font-size: 1rem;
  color: var(--el-text-color-secondary);
  margin: 0;
}

.domain-api-facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 6px 16px;
  margin: 16px 0 0;
  font-size: 14px;
}

.domain-api-facts dt {
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.domain-api-facts dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.domain-api-facts a {
  color: var(--el-color-primary);
}

.version-instructions {
  font-size: 16px;
  margin: 20px 0;
  line-height: 1.6;
  color: var(--el-text-color-regular);
}

.placeholder-tags {
  margin-top: 30px;
  text-align: left;
}

.placeholder-tags h3 {
  font-size: 18px;
  margin-bottom: 20px;
  color: var(--obp-text-strong);
}

.tags-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: flex-start;
}

div {
  font-size: 14px;
}

.content :deep(strong) {
  font-family: 'Roboto', sans-serif;
}

.content :deep(p a) {
  line-height: 28px;
  padding: 5px;
  margin: 3px;
  color: var(--obp-text-strong);
  font-family: 'Roboto', sans-serif;
  font-size: 14px;
  text-decoration: none;
  border-radius: 5px;
  background-color: var(--obp-header-link-bg);
}

.pager {
  position: absolute;
  bottom: 0;
}

.pager-left {
  display: flex;
  justify-content: left;
  align-items: center;
  min-width: 0;
  padding-right: 10px;
}

.pager-right {
  display: flex;
  justify-content: right;
  align-items: center;
  min-width: 0;
  padding-left: 10px;
}

.pager-left .el-icon,
.pager-right .el-icon {
  flex-shrink: 0;
}

.footer {
  max-height: 30px;
}

.divider {
  margin-top: -15px;
}

.pager-router-link {
  font-family: 'Roboto', sans-serif;
  text-decoration: none;
  color: var(--obp-text-strong);
  /* Long endpoint titles are cut short on one line; the full title shows on hover. */
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* show only the star, without the browser's button box */
.favorite {
  padding: 0;
  border: none;
  background: none;
  font-family: inherit;
  font-size: 28px;
  cursor: pointer;
  line-height: 1;
}</style>
