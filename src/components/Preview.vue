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
import { ref, reactive, computed, inject, onBeforeMount, onMounted, onUnmounted } from 'vue'
import { onBeforeRouteUpdate, useRoute } from 'vue-router'
import { getOperationDetails } from '../obp/resource-docs'
import { ElNotification, FormInstance } from 'element-plus'
import { OBP_API_DEFAULT_RESOURCE_DOC_VERSION, get, create, update, discard, createEntitlement, getCurrentUser, getUserEntitlements } from '../obp'
import { obpResourceDocsKey } from '@/obp/keys'
import JsonEditorVue from 'json-editor-vue'
import { Mode } from 'vanilla-jsoneditor'
import 'vanilla-jsoneditor/themes/jse-theme-dark.css'
import * as cheerio from 'cheerio'

const elMessageDuration = 5500
const configVersion = OBP_API_DEFAULT_RESOURCE_DOC_VERSION
const url = ref('')
const roleName = ref('')
const method = ref('')
const header = ref('')
const responseHeaderTitle = ref('TYPICAL SUCCESSFUL RESPONSE')
const exampleBodyTitle = ref('REQUEST BODY')
const oldExampleBodyContent = ref('')
const successResponseBody = ref('')
const isLargeResponse = ref(false)
const largeResponseJson = ref(null)
const exampleRequestBody = ref('')
const jsonEditorContainerRef = ref(null)
const requiredRoles = ref([])
const validations = ref([])
const possibleErrors = ref([])
const connectorMethods = ref([])
const showRequiredRoles = ref(true)
const showValidations = ref(true)
const showPossibleErrors = ref(true)
const showConnectorMethods = ref(true)
const isUserLogon = ref(true)
const userEntitlements = ref([])
const type = ref('')
const isLoading = ref(false)
const resourceDocs = inject(obpResourceDocsKey)
const footNote = ref({
  operationId: '',
  version: '',
  functionName: '',
  messageTags: ''
})

const requestFormRef = reactive<FormInstance>({})
const requestForm = reactive({ url: '' })

const roleFormRef = reactive<FormInstance>({})
const roleForm = reactive({})

// Real host the request will actually hit (VITE_ vars are inlined by Vite at build time,
// so this is safe to read on the client without a server round-trip).
const resolvedRequestUrl = computed(() => {
  const host = import.meta.env.VITE_OBP_API_HOST
  if (!host || !url.value) {
    return url.value
  }
  return `${host}${url.value}`
})

const replaceUrlPlaceholders = () => {
  const selectedBankId = localStorage.getItem('obp-selected-bank-id')
  if (selectedBankId && url.value) {
    url.value = url.value.replace(/BANK_ID/g, selectedBankId)
  }
}

const setOperationDetails = (id: string, version: string): void => {
  const operation = getOperationDetails(version, id, resourceDocs)

  // Safety check: if operation doesn't exist (e.g., after version change), return early
  if (!operation) {
    console.warn(`Operation "${id}" not found in version "${version}"`)
    return
  }

  // Replace the version in the URL with the current viewing version
  // This ensures users test against the version they're viewing (e.g., v6.0.0)
  // even if the endpoint was originally defined in an earlier version (e.g., v3.1.0)
  if (operation?.specified_url) {
    // Extract version without OBP prefix for URL replacement (e.g., "OBPv6.0.0" -> "v6.0.0")
    const versionWithoutPrefix = version.replace('OBP', '')
    // Replace /obp/vX.X.X/ with the current version
    url.value = operation.specified_url.replace(/\/obp\/v\d+\.\d+\.\d+\//, `/obp/${versionWithoutPrefix}/`)
  } else {
    url.value = operation?.specified_url
  }
  replaceUrlPlaceholders()
  method.value = operation?.request_verb
  exampleRequestBody.value = operation.example_request_body
  requiredRoles.value = operation.roles || []
  possibleErrors.value = operation.error_response_bodies
  connectorMethods.value = operation.connector_methods
  showRequiredRoles.value = requiredRoles.value.length > 0
  showValidations.value = validations.value.length > 0
  showPossibleErrors.value = possibleErrors.value.length > 0
  showConnectorMethods.value = true
  footNote.value.operationId = operation.operation_id
  footNote.value.version = operation.implemented_by.version
  footNote.value.functionName = operation.implemented_by.function
  footNote.value.messageTags = operation.tags.join(',')

  highlightCode(operation.success_response_body)
  setType(method.value)
}

const setRoleForm = () => {
  if (requiredRoles.value) {
    requiredRoles.value.forEach((role, idx) => {
      roleForm[`role${role.role}${idx}`] = role.role
    })
  }
}

const refreshEntitlements = async () => {
  const currentUser = await getCurrentUser()
  if (currentUser.username) {
    const entitlements = await getUserEntitlements()
    if (entitlements && entitlements.list) {
      userEntitlements.value = entitlements.list
    }
  }
}

const hasEntitlement = (roleName: string, bankId: string = '', requiresBankId: boolean = false): boolean => {
  if (!userEntitlements.value || userEntitlements.value.length === 0) {
    return false
  }

  if (requiresBankId) {
    // For bank-level roles, check if user has the role for the specific bank
    // Only return true if bankId is provided and matches
    if (!bankId) {
      return false
    }
    return userEntitlements.value.some(e => e.role_name === roleName && e.bank_id === bankId)
  } else {
    // For system-wide roles, just check if user has the role
    return userEntitlements.value.some(e => e.role_name === roleName)
  }
}

const getEntitlementBankIds = (roleName: string): string[] => {
  if (!userEntitlements.value || userEntitlements.value.length === 0) {
    return []
  }
  return userEntitlements.value
    .filter(e => e.role_name === roleName && e.bank_id)
    .map(e => e.bank_id)
}

const setType = (method) => {
  switch (method) {
    case 'POST': {
      type.value = 'success'
      break
    }
    case 'PUT': {
      type.value = 'warning'
      break
    }
    case 'DELETE': {
      type.value = 'danger'
      break
    }
    default: {
      type.value = 'primary'
      break
    }
  }
}
// exampleRequestBody only reflects the editor's content once vanilla-
// jsoneditor's onChange fires, which is debounced (json-editor-vue defaults
// to 300ms, and still resolves asynchronously even with debounce set to 0).
// Submitting immediately after typing or programmatically setting the body
// can race ahead of that sync and send stale (or empty) content. The
// underlying CodeMirror editor's own DOM is updated synchronously on every
// edit, so read the request body straight from there instead of relying on
// the debounced ref. Falls back to exampleRequestBody if the DOM node isn't
// found for any reason (e.g. editor not yet mounted).
const getCurrentRequestBodyText = () => {
  const editorContentEl = jsonEditorContainerRef.value?.querySelector?.('.cm-content')
  const domText = editorContentEl?.innerText
  if (domText) {
    try {
      // CodeMirror virtualises long content -- only the rendered viewport is
      // present in the DOM, so a sufficiently long example can come back
      // truncated (and therefore invalid JSON) here even though the
      // editor's actual document is complete. Validating before trusting it
      // avoids silently submitting a truncated body; fall through to the
      // ref below instead, which for an unedited pre-filled example still
      // holds the complete text from the API response (never rendered
      // through CodeMirror, so never truncated by it).
      JSON.parse(domText.trim())
      return domText
    } catch (e) {
      // fall through to exampleRequestBody.value below
    }
  }
  return exampleRequestBody.value
}
const submitRequest = async () => {
  if (url.value) {
    isLoading.value = true
    try {
      switch (method.value) {
        case 'POST': {
          highlightCode(
            await create(
              url.value,
              (() => {
                const rawBody = getCurrentRequestBodyText()
                const maybeBody = typeof rawBody === 'string' ? rawBody.trim() : rawBody
                return maybeBody ? maybeBody : undefined
              })()
            )
          )
          break
        }
        case 'PUT': {
          highlightCode(
            await update(
              url.value,
              (() => {
                const rawBody = getCurrentRequestBodyText()
                const maybeBody = typeof rawBody === 'string' ? rawBody.trim() : rawBody
                return maybeBody ? maybeBody : undefined
              })()
            )
          )
          break
        }
        case 'DELETE': {
          highlightCode(await discard(url.value))
          break
        }
        default: {
          highlightCode(await get(url.value))
          break
        }
      }
      responseHeaderTitle.value = 'RESPONSE'
    } finally {
      isLoading.value = false
    }
  } else {
    ElNotification({
      duration: elMessageDuration,
      message: 'URL path is required.',
      type: 'error'
    })
  }
}
const submit = async (form: FormInstance, fn: () => void) => {
  if (!form) return
  fn(form).then(() => {})
}
// Helper function to recursively parse double-encoded JSON strings
const parseDoubleEncodedJson = (obj: any): any => {
  if (obj === null || obj === undefined) {
    return obj
  }

  // If it's a string, try to parse it as JSON
  if (typeof obj === 'string') {
    // Skip strings that can't be JSON (must start with { [ or ")
    const trimmed = obj.trimStart()
    if (trimmed.length === 0 || (trimmed[0] !== '{' && trimmed[0] !== '[' && trimmed[0] !== '"')) {
      return obj
    }
    try {
      const parsed = JSON.parse(obj)
      // Recursively parse the result in case it's triple-encoded or more
      return parseDoubleEncodedJson(parsed)
    } catch (e) {
      // If parsing fails, return the original string
      return obj
    }
  }

  // If it's an array, recursively parse each element
  if (Array.isArray(obj)) {
    return obj.map(item => parseDoubleEncodedJson(item))
  }

  // If it's an object, recursively parse each property
  if (typeof obj === 'object') {
    const result = {}
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        result[key] = parseDoubleEncodedJson(obj[key])
      }
    }
    return result
  }

  // For other types (numbers, booleans, etc.), return as-is
  return obj
}

const highlightCode = (json) => {
  if (!json) {
    successResponseBody.value = ''
    return
  }

  let dataToFormat
  if (json.error) {
    dataToFormat = parseDoubleEncodedJson(json.error)
  } else {
    dataToFormat = parseDoubleEncodedJson(json)
  }

  const jsonString = JSON.stringify(dataToFormat, null, 4)

  // For large responses, show plain text without highlighting to avoid freezing the UI
  if (jsonString.length > 50000) {
    isLargeResponse.value = true
    largeResponseJson.value = jsonString
    successResponseBody.value = jsonString.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return
  }

  isLargeResponse.value = false
  largeResponseJson.value = null

  const highlighted = hljs.highlight(jsonString, { language: 'json' }).value
  const lineCount = jsonString.split('\n').length

  if (lineCount > 500) {
    successResponseBody.value = highlighted
  } else {
    successResponseBody.value = hljs.lineNumbersValue(highlighted)
  }
}

const isFormatting = ref(false)

const formatLargeResponse = () => {
  if (!largeResponseJson.value) return
  const jsonString = largeResponseJson.value

  isFormatting.value = true

  const worker = new Worker('/js/worker/highlight-worker.js')
  worker.onmessage = (event) => {
    const highlighted = event.data
    const lineCount = jsonString.split('\n').length

    if (lineCount > 500) {
      successResponseBody.value = highlighted
    } else {
      successResponseBody.value = hljs.lineNumbersValue(highlighted)
    }

    isLargeResponse.value = false
    largeResponseJson.value = null
    isFormatting.value = false
    worker.terminate()
  }
  worker.onerror = (err) => {
    console.error('Highlight worker error:', err)
    isFormatting.value = false
    worker.terminate()
  }
  worker.postMessage(jsonString)
}

const submitSingleEntitlement = async (formRole: any, idx: number) => {
  const role = roleForm[`role${formRole.role}${idx}`]

  if (formRole.requires_bank_id) {
    // Bank-level entitlement
    const bankId = roleForm[`bankId${formRole.role}${idx}`]

    if (!role || !bankId) {
      ElNotification({
        duration: elMessageDuration,
        title: 'Validation Error',
        message: 'Please fill in both Role and Bank ID fields',
        position: 'bottom-right',
        type: 'warning'
      })
      return
    }

    try {
      const response = await createEntitlement(bankId, role)

      // Check if response is an error object (from superagent)
      const isError = response && typeof response === 'object' && 'error' in response
      const errorBody = isError ? response.error : null

      if (isError && errorBody && errorBody.code >= 400) {
        // Parse error message from body
        let errorMessage = 'Failed to create entitlement'
        if (errorBody.message) {
          // Message might be double-encoded JSON string
          try {
            const parsed = JSON.parse(errorBody.message)
            errorMessage = parsed.message || parsed.error || errorBody.message
          } catch {
            errorMessage = errorBody.message
          }
        }

        ElNotification({
          duration: elMessageDuration,
          title: 'Request Failed',
          message: errorMessage,
          position: 'bottom-right',
          type: 'error'
        })
      } else {
        ElNotification({
          duration: elMessageDuration,
          title: 'Success',
          message: `Entitlement "${role}" requested successfully for bank "${bankId}"`,
          position: 'bottom-right',
          type: 'success'
        })
        // Refresh entitlements after successful request
        await refreshEntitlements()
      }
    } catch (error: any) {
      ElNotification({
        duration: elMessageDuration,
        title: 'Request Failed',
        message: error.message || 'An error occurred while requesting the entitlement',
        position: 'bottom-right',
        type: 'error'
      })
    }
  } else {
    // System-wide entitlement (no bank_id required)
    if (!role) {
      ElNotification({
        duration: elMessageDuration,
        title: 'Validation Error',
        message: 'Please select a role',
        position: 'bottom-right',
        type: 'warning'
      })
      return
    }

    try {
      // System-wide entitlement uses empty string for bank_id
      const response = await createEntitlement('', role)

      // Check if response is an error object (from superagent)
      const isError = response && typeof response === 'object' && 'error' in response
      const errorBody = isError ? response.error : null

      if (isError && errorBody && errorBody.code >= 400) {
        // Parse error message from body
        let errorMessage = 'Failed to create entitlement'
        if (errorBody.message) {
          // Message might be double-encoded JSON string
          try {
            const parsed = JSON.parse(errorBody.message)
            errorMessage = parsed.message || parsed.error || errorBody.message
          } catch {
            errorMessage = errorBody.message
          }
        }

        ElNotification({
          duration: elMessageDuration,
          title: 'Request Failed',
          message: errorMessage,
          position: 'bottom-right',
          type: 'error'
        })
      } else {
        ElNotification({
          duration: elMessageDuration,
          title: 'Success',
          message: `System-wide entitlement "${role}" requested successfully`,
          position: 'bottom-right',
          type: 'success'
        })
        // Refresh entitlements after successful request
        await refreshEntitlements()
      }
    } catch (error: any) {
      ElNotification({
        duration: elMessageDuration,
        title: 'Request Failed',
        message: error.message || 'An error occurred while requesting the entitlement',
        position: 'bottom-right',
        type: 'error'
      })
    }
  }
}

const submitEntitlement = async () => {
  for (const [idx, formRole] of requiredRoles.value.entries()) {
    const role = roleForm[`role${formRole.role}${idx}`]

    if (formRole.requires_bank_id) {
      // Bank-level entitlement
      const bankId = roleForm[`bankId${formRole.role}${idx}`]

      if (!role || !bankId) {
        ElNotification({
          duration: elMessageDuration,
          title: 'Missing Information',
          message: 'Bank ID is required for this role.',
          position: 'bottom-right',
          type: 'error'
        })
        continue
      }

      if (!isUserLogon.value) {
        ElNotification({
          duration: elMessageDuration,
          title: 'Not Authenticated',
          message: 'Please login to request this role.',
          position: 'bottom-right',
          type: 'error'
        })
        continue
      }

      try {
        const response = await createEntitlement(bankId, role)

        // Check if response is an error object (from superagent)
        const isError = response && response.error && response.error.response
        const errorBody = isError ? response.error.response.body : null
        const statusCode = isError ? response.error.status : null

        if (isError && errorBody && errorBody.code >= 400) {
          // Parse error message from body
          let errorMessage = 'Failed to create entitlement'
          if (errorBody.message) {
            // Message might be double-encoded JSON string
            try {
              const parsedMessage = JSON.parse(errorBody.message)
              errorMessage = parsedMessage.message || errorBody.message
            } catch {
              errorMessage = errorBody.message
            }
          }

          ElNotification({
            duration: elMessageDuration,
            title: `Error (${errorBody.code})`,
            message: errorMessage,
            position: 'bottom-right',
            type: 'error'
          })
        } else {
          // Success
          ElNotification({
            duration: elMessageDuration,
            title: 'Success',
            message: `Entitlement "${role}" requested successfully for bank "${bankId}"`,
            position: 'bottom-right',
            type: 'success'
          })
          // Refresh entitlements after successful request
          await refreshEntitlements()
        }
      } catch (error: any) {
        ElNotification({
          duration: elMessageDuration,
          title: 'Request Failed',
          message: error.message || 'An error occurred while requesting the entitlement',
          position: 'bottom-right',
          type: 'error'
        })
      }
    } else {
      // System-wide entitlement (no bank_id required)
      if (!role) {
        ElNotification({
          duration: elMessageDuration,
          title: 'Missing Information',
          message: 'Role name is required.',
          position: 'bottom-right',
          type: 'error'
        })
        continue
      }

      if (!isUserLogon.value) {
        ElNotification({
          duration: elMessageDuration,
          title: 'Not Authenticated',
          message: 'Please login to request this role.',
          position: 'bottom-right',
          type: 'error'
        })
        continue
      }

      try {
        // System-wide entitlement uses empty string for bank_id
        const response = await createEntitlement('', role)

        // Check if response is an error object (from superagent)
        const isError = response && response.error && response.error.response
        const errorBody = isError ? response.error.response.body : null
        const statusCode = isError ? response.error.status : null

        if (isError && errorBody && errorBody.code >= 400) {
          // Parse error message from body
          let errorMessage = 'Failed to create entitlement'
          if (errorBody.message) {
            // Message might be double-encoded JSON string
            try {
              const parsedMessage = JSON.parse(errorBody.message)
              errorMessage = parsedMessage.message || errorBody.message
            } catch {
              errorMessage = errorBody.message
            }
          }

          ElNotification({
            duration: elMessageDuration,
            title: `Error (${errorBody.code})`,
            message: errorMessage,
            position: 'bottom-right',
            type: 'error'
          })
        } else {
          // Success
          ElNotification({
            duration: elMessageDuration,
            title: 'Success',
            message: `System-wide entitlement "${role}" requested successfully`,
            position: 'bottom-right',
            type: 'success'
          })
          // Refresh entitlements after successful request
          await refreshEntitlements()
        }
      } catch (error: any) {
        ElNotification({
          duration: elMessageDuration,
          title: 'Request Failed',
          message: error.message || 'An error occurred while requesting the entitlement',
          position: 'bottom-right',
          type: 'error'
        })
      }
    }
  }
}
onBeforeMount(async () => {
  const route = useRoute()
  const version = route.params.version ? route.params.version : configVersion

  // Only set operation details if operationid exists
  if (route.query.operationid) {
    setOperationDetails(route.query.operationid, version)
  }

  const currentUser = await getCurrentUser()
  isUserLogon.value = currentUser.username

  // Fetch user entitlements
  if (currentUser.username) {
    const entitlements = await getUserEntitlements()
    if (entitlements && entitlements.list) {
      userEntitlements.value = entitlements.list
    }
  }

  setRoleForm()
})
onBeforeRouteUpdate(async (to) => {
  const version = to.params.version ? to.params.version : configVersion

  // Only set operation details if operationid exists
  if (to.query.operationid) {
    setOperationDetails(to.query.operationid, version)
    responseHeaderTitle.value = 'TYPICAL SUCCESSFUL RESPONSE'
  }

  // Refresh entitlements on route change
  await refreshEntitlements()

  setRoleForm()
})

const onBankSelected = (event: Event) => {
  const bankId = (event as CustomEvent).detail
  if (bankId && url.value) {
    url.value = url.value.replace(/BANK_ID/g, bankId)
  }
}

onMounted(() => {
  window.addEventListener('obp-bank-selected', onBankSelected)
})

onUnmounted(() => {
  window.removeEventListener('obp-bank-selected', onBankSelected)
})

const copyToClipboard = () => {
  let rawJson = '';

  // If we have the raw JSON string stored (large response), use it directly
  if (largeResponseJson.value) {
    rawJson = largeResponseJson.value;
  } else {
    // Parse the HTML content with Cheerio
    const $ = cheerio.load(successResponseBody.value);

    // Try extracting from line-numbered elements first
    const jsonLines: string[] = [];
    $('.hljs-ln-code').each((_, element) => {
        jsonLines.push($(element).text());
    });

    if (jsonLines.length > 0) {
      rawJson = jsonLines.join('\n');
    } else {
      // Fallback: extract text from the full content (highlighted without line numbers)
      rawJson = $.text();
    }
  }

  navigator.clipboard.writeText(rawJson).then(() => {
    ElNotification({
      message: 'Response copied to clipboard!',
      type: 'success',
      duration: elMessageDuration
    });
  }).catch(() => {
    // Fallback for older browsers
    const textArea = document.createElement('textarea');
    textArea.value = rawJson;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
    ElNotification({
      message: 'Response copied to clipboard!',
      type: 'success',
      duration: elMessageDuration
    });
  });
};

const onJsonEditorChange = (updatedContent) => {
  oldExampleBodyContent.value = exampleRequestBody.value;
  try {
    // In text mode, vanilla-jsoneditor returns { text: "..." }
    // Extract the text property if it exists
    const content = updatedContent?.text !== undefined ? updatedContent.text : updatedContent;
    exampleRequestBody.value = content;
  } catch (e) {
    exampleRequestBody.value = oldExampleBodyContent.value;
    console.log(`JSON not valid: ${e}`);
  }

}

const onError = (error) => {
  console.error(error)
  try {
    exampleRequestBody.value = oldExampleBodyContent.value
  } catch (e) {
    console.error(e)
  }
}

</script>

<template>
  <main>
    <el-form ref="requestFormRef" :model="requestForm" @submit.prevent>
      <el-form-item prop="url">
        <div class="flex-request-preview-panel">
          <!-- aria-label gives screen readers a name for the field -->
          <input
            type="text"
            :aria-label="$t('preview.request_url')"
            v-model="url"
            :set="(requestForm.url = url)"
            id="search-input"
            @keyup.enter="submit(requestFormRef, submitRequest)"
          />
          <el-button
            :type="type"
            :loading="isLoading"
            id="search-button"
            @click="submit(requestFormRef, submitRequest)"
            >{{ method }}</el-button
          >
        </div>
      </el-form-item>
    </el-form>
    <div class="flex-preview-panel">
      <input
        type="text"
        aria-label="Request Header"
        v-model="header"
        placeholder="Request Header (Header1:Value1::Header2:Value2)"
      />
    </div>
    <div class="json-editor-container" v-show="method === 'POST' || method === 'PUT' || method === 'DELETE'">
      <p class="header-container request-body-header">{{ exampleBodyTitle }}:</p>
      <div class="json-editor jse-theme-dark" ref="jsonEditorContainerRef">
        <JsonEditorVue
          v-model="exampleRequestBody"
          :stringified="true"
          :mode="Mode.text"
          v-bind="{/* local props & attrs */}"
          :onChange="onJsonEditorChange"
          :mainMenuBar="false"
        />
      </div>

    </div>
    <div v-show="successResponseBody" class="success-response-container">
      <div class="success-response-header-container">
        <p class="header-container success-response-header">{{ responseHeaderTitle }}:</p>
        <button v-if="isLargeResponse" @click="formatLargeResponse" :disabled="isFormatting" class="copy-button icon-md-heavy" title="Format JSON (may be slow for large responses)"><i v-if="!isFormatting" class="material-icons">auto_fix_high</i><i v-else class="material-icons spinning">hourglass_empty</i></button>
        <button @click="copyToClipboard" class="copy-button icon-md-heavy" title="Copy to Clipboard"><i class="material-icons">content_copy</i></button>
      </div>
      <pre>
        <code><div id="code" v-html="successResponseBody"></div></code>
      </pre>
    </div>
    <el-form ref="roleFormRef" :model="roleForm">
      <div v-show="showRequiredRoles">
        <p>{{ $t('preview.required_roles') }}:</p>
        <el-alert v-show="!isUserLogon" type="info" show-icon :closable="false">
          <p>Please login to request Roles.</p>
        </el-alert>
        <ul>
          <li
            v-for="(role, idx) in requiredRoles"
            :key="role.role"
            :name="role.role"

          >
            <div class="role-header">
              <div class="role-name-section">
                <p>{{ role.role }}</p>
                <!-- Show existing bank IDs for bank-level roles -->
                <div v-if="role.requires_bank_id && getEntitlementBankIds(role.role).length > 0" class="existing-entitlements">
                  <span class="entitlement-label">You have this at:</span>
                  <span
                    v-for="bankId in getEntitlementBankIds(role.role)"
                    :key="bankId"
                    class="bank-id-badge"
                  >
                    {{ bankId }}
                  </span>
                </div>
                <!-- Always show input for bank-level roles when logged in -->
                <el-form-item
                  v-show="isUserLogon && role.requires_bank_id"
                  :prop="`bankId${role.role}${idx}`"
                  class="role-bank-id-input"
                >
                  <!-- the role's name tells several Bank ID fields apart -->
                  <input
                    type="text"
                    :aria-label="`Bank ID for ${role.role}`"
                    v-model="roleForm[`bankId${role.role}${idx}`]"
                    placeholder="Bank ID"
                  />
                </el-form-item>
              </div>
              <!-- Show "You have this Entitlement" only for system-wide roles -->
              <span
                v-if="!role.requires_bank_id && hasEntitlement(role.role, '', role.requires_bank_id)"
                class="entitlement-owned-text"
              >
                You have this Entitlement
              </span>
              <!-- For bank-level roles, always show Request button when logged in -->
              <!-- For system-wide roles, only show if they don't have it -->
              <el-button
                class="role-request-button"
                v-show="isUserLogon && (role.requires_bank_id || !hasEntitlement(role.role, '', role.requires_bank_id))"
                @click="submit(roleFormRef, () => submitSingleEntitlement(role, idx))"
                size="small"
                >Request</el-button
              >
            </div>
          </li>
        </ul>
      </div>
    </el-form>
    <!--<div v-show="showValidations">-->
    <el-divider class="divider" />
    <div>
      <p>{{ $t('preview.validations') }}:</p>
      <!--TODO: implementation; replace hard coded.-->
      <div>
        <ul>
          <li>Required JSON Validation: No</li>
          <li>Allowed Authentication Types: Not set</li>
        </ul>
      </div>
    </div>
    <el-divider class="divider" />
    <div v-show="showPossibleErrors">
      <p>{{ $t('preview.possible_errors') }}:</p>
      <ul>
        <li v-for="error in possibleErrors" :key="error" :name="error">
          {{ error }}
        </li>
      </ul>
    </div>
    <el-divider class="divider" />
    <div v-show="showConnectorMethods">
      <p>{{ $t('preview.connector_methods') }}:</p>
      <ul>
        <li v-for="method in connectorMethods" :key="method" :name="method">
          <a id="conector-method-link" :href="`/message-docs/rabbitmq_vOct2024/#${method}` " >
            {{ method }}
          </a>
        </li>
      </ul>
    </div>
    <el-divider class="divider" />
    <div>
      <p class="footnote">
        Implemented in: {{ footNote.version }} by function_name: {{ footNote.functionName }} (operation_id: {{ footNote.operationId }}). Message Tags: {{ footNote.messageTags }}
      </p>
    </div>
    <div>
      <p class="footnote">{{ $t('preview.request_url') }}: <a id="resolved-request-url" :href="resolvedRequestUrl" target="_blank" rel="noopener noreferrer">{{ resolvedRequestUrl }}</a></p>
    </div>
    <br />
  </main>
</template>

<style scoped>
template {
  overflow: auto;
  max-height: 900px;
}
main {
  margin: 25px;
  /* text colour comes from the light or dark theme */
  font-family: 'Roboto', sans-serif;
  font-size: 14px;
}
span {
  font-size: 28px;
}
pre {
  padding: 0px 30px 0px 30px;
  max-height: 340px;
  overflow: auto;
  background-color: var(--obp-panel-dark-raised);
  font-size: 14px;
  margin: 0;
  font-family: 'Roboto', sans-serif;
  font-weight: normal;
}
pre span {
  all: unset; /* Reset all default styles */
}
input[type='text'] {
  color: #ffffff;
  font-size: 14px;
  font-family: 'Roboto', sans-serif;
  font-weight: normal;
  border: none;
  width: 100%;
  height: 32px;
  padding-left: 10px;
  background-color: var(--obp-panel-dark-raised);
  -webkit-border-radius: 5px;
  -moz-border-radius: 5px;
  border-radius: 5px;
}
input[type='text']:focus {
  outline: none;
}
ul {
  margin-left: -10px;
  list-style: none;
  padding: 0;
}
li {
  padding: 15px;
  margin-bottom: 15px;
  border: 1px solid #414d63;
  border-radius: 6px;
  background-color: rgba(65, 77, 99, 0.2);
}
li:last-child {
  margin-bottom: 0;
}
.content p a::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 1px;
  background-color: var(--el-border-color-light);
  z-index: var(--el-index-normal);
}
.request-body-header {
  background-color: #010B20;
  margin-right: auto;
  margin-top: 0;
}
.json-editor-container {
  display: flex;
  flex-direction: column;
  margin-left: -25px;
  margin-right: -25px;
  background-color: #010B20;
  padding: 25px 25px 25px 25px;
}
.json-editor {
  /* the list of default vars to change can be found here: https://github.com/josdejong/svelte-jsoneditor/blob/main/src/lib/themes/defaults.scss */
  width: 100%;
  margin-left: -5px;
  margin-right: -5px;
  --jse-theme-color: #010B20;
  --jse-key-color: #ffffff;
  --jse-value-color: #6a8759;
  --jse-value-color-string: #6a8759;
  --jse-background-color: #010B20;
  --jse-context-menu-background: #010B20;
  --jse-theme-color-highlight: #010B20;
  --jse-context-menu-pointer-hover-background: var(--obp-panel-dark-raised);
  --jse-context-menu-background-highlight: var(--obp-panel-dark-raised);
  --jse-context-menu-pointer-background: var(--obp-panel-dark-raised);
  --jse-context-menu-tip-background: var(--obp-panel-dark-raised);
  --jse-modal-background: #010B20;
  --jse-panel-background: #010B20;
  --jse-font-family-mono: 'Roboto', 'Courier New', monospace;
  --jse-main-border: none;
}
.flex-preview-panel {
  display: flex;
  flex-direction: row;
  padding-bottom: 18px;
}
.flex-role-preview-panel {
  display: flex;
  flex-direction: row;
  padding-bottom: 12px;
}
.flex-request-preview-panel {
  display: flex;
  flex-direction: row;
}
.footnote {
  color: var(--el-color-info);
  font-size: 12px;
}
#resolved-request-url {
  /* Override the broad `span { font-size: 28px; }` rule above so this reads
     the same small size as the rest of the .footnote line it lives in. Color
     matches the surrounding .footnote text (not the browser's default link
     blue); underline is the only visual cue that it's clickable. */
  font-size: inherit;
  color: inherit;
  text-decoration: underline;
}
.divider {
  border-top: 1px var(--obp-panel-dark-raised) solid;
  margin-left: -25px;
  padding-right: 50px;
}
#search-input {
  -webkit-border-top-right-radius: 0;
  -moz-border-top-right-radius: 0;
  border-top-right-radius: 0;
  -webkit-border-bottom-right-radius: 0;
  -moz-border-bottom-right-radius: 0;
  border-bottom-right-radius: 0;
}
#search-button {
  height: 34px;
  -webkit-border-top-left-radius: 0;
  -moz-border-top-left-radius: 0;
  border-top-left-radius: 0;
  -webkit-border-bottom-left-radius: 0;
  -moz-border-bottom-left-radius: 0;
  border-bottom-left-radius: 0;
}
#request-role-button {
  margin-left: 30px;
}
#request-role-button-panel {
  width: 95%;
  margin: 0 0 -30px 0;
}
.role-header {
  display: flex;
  align-items: center;
  gap: 15px;
  justify-content: space-between;
}
.role-name-section {
  display: flex;
  align-items: center;
  gap: 15px;
  flex: 1;
}
.role-bank-id-input {
  margin-bottom: 0;
}
.role-bank-id-input input {
  width: 200px;
}
.role-request-button {
  margin-left: auto;
}
.role-header p {
  margin: 0;
  white-space: nowrap;
}
.entitlement-owned-text {
  color: var(--el-color-success);
  font-weight: 500;
  font-size: 14px;
}
.existing-entitlements {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.entitlement-label {
  color: var(--el-color-success);
  font-weight: 500;
  font-size: 13px;
}
.bank-id-badge {
  background-color: rgba(103, 194, 58, 0.2);
  color: var(--el-color-success);
  padding: 2px 10px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 500;
  border: 1px solid rgba(103, 194, 58, 0.3);
}

#conector-method-link {
  color: white !important;
}
.success-response-header-container {
  margin-left: 25px;
  margin-right: 25px;
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  background-color: var(--obp-panel-dark-raised);
}
.success-response-header {
  margin-top: 25px;
}
.success-response-container{
  background-color: var(--obp-panel-dark-raised);
  margin-right: -25px;
  margin-left: -25px;
}
.copy-button {
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.copy-button .material-icons {
  font-size: 20px;
  color: #757575;
  transition: color 0.2s ease, transform 0.2s ease;
}

.copy-button:hover .material-icons {
  color: #424242;
  transform: scale(1.1);
}

.copy-button:active .material-icons {
  color: #212121;
  transform: scale(0.95);
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
