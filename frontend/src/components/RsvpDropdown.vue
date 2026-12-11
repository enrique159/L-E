<template>
  <div ref="root" class="rsvp-dropdown" @keydown.esc.stop.prevent="closeAndFocus" @focusout="handleFocusOut">
    <button
      ref="trigger"
      class="rsvp-dropdown-trigger"
      :class="[`is-${modelValue}`, { 'is-open': open }]"
      type="button"
      :disabled="disabled"
      :aria-label="`Asistencia de ${name}: ${selected.label}`"
      :aria-expanded="open"
      :aria-controls="menuId"
      @click="toggle"
    >
      <component :is="selected.icon" :size="16" aria-hidden="true" />
      <span>{{ selected.label }}</span>
      <ChevronDown class="rsvp-dropdown-chevron" :size="16" aria-hidden="true" />
    </button>
    <fieldset v-if="open" :id="menuId" class="rsvp-dropdown-menu">
      <legend class="sr-only">Asistencia de {{ name }}</legend>
      <label v-for="option in options" :key="option.value" class="rsvp-dropdown-option" :class="[`is-${option.value}`, { 'is-selected': modelValue === option.value }]">
        <input
          :checked="modelValue === option.value"
          type="radio"
          :name="menuId"
          :value="option.value"
          @change="choose(option.value)"
        />
        <component :is="option.icon" :size="17" aria-hidden="true" />
        <span>{{ option.label }}</span>
        <Check v-if="modelValue === option.value" class="rsvp-dropdown-check" :size="15" aria-hidden="true" />
      </label>
    </fieldset>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { Check, CheckCircle2, ChevronDown, Clock3, XCircle } from '@lucide/vue'

const props = defineProps({
  modelValue: { type: String, required: true },
  name: { type: String, required: true },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])
const options = [
  { value: 'pending', label: 'Pendiente', icon: Clock3 },
  { value: 'confirmed', label: 'Sí asistirá', icon: CheckCircle2 },
  { value: 'declined', label: 'No asistirá', icon: XCircle },
]
const selected = computed(() => options.find((option) => option.value === props.modelValue) ?? options[0])
const menuId = `rsvp-menu-${useId()}`
const root = ref(null)
const trigger = ref(null)
const open = ref(false)

async function toggle() {
  open.value = !open.value
  if (open.value) {
    await nextTick()
    root.value?.querySelector('input:checked')?.focus()
  }
}
function closeAndFocus() {
  if (!open.value) return
  open.value = false
  trigger.value?.focus()
}
function choose(value) {
  if (value !== props.modelValue) emit('update:modelValue', value)
  closeAndFocus()
}
function handleFocusOut() {
  // El foco puede salir antes de que el clic en la etiqueta active el radio.
  setTimeout(() => {
    if (!root.value?.contains(document.activeElement)) open.value = false
  }, 0)
}
function handlePointerDown(event) {
  if (!root.value?.contains(event.target)) open.value = false
}
onMounted(() => document.addEventListener('pointerdown', handlePointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', handlePointerDown))
</script>
