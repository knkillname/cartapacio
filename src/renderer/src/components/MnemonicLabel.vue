<script lang="ts">
import { computed, defineComponent, h, type PropType } from 'vue';
import { mnemonicParts } from '../composables/useAccessKeys';

export default defineComponent({
  name: 'MnemonicLabel',
  props: {
    label: { type: String, required: true },
    mnemonic: { type: String as PropType<string | null>, default: null }
  },
  setup(props) {
    const parts = computed(() => mnemonicParts(props.label, props.mnemonic));
    return () => {
      const current = parts.value;
      const children = current.match
        ? [current.before, h('u', { class: 'cp-mnemonic' }, current.match), current.after]
        : [current.before];
      return h('span', { class: 'cp-mnemonic-label' }, children);
    };
  }
});
</script>
