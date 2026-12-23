<script lang="ts">
  import { Field, HelperText } from '@immich/ui';
  import type { Snippet } from 'svelte';

  type Props = { label?: string; description?: string; required?: boolean; error?: string; children: Snippet };

  const { label, description, required = false, error, children }: Props = $props();
  const id = $props.id();
  const errorId = `error-${id}`;

  const exposeError = (field: HTMLElement) => {
    const control = field.querySelector('input, textarea, button');
    if (!control) {
      return;
    }

    const describedBy = control.getAttribute('aria-describedby') ?? '';
    control.setAttribute('aria-describedby', `${describedBy} ${errorId}`.trim());
    control.setAttribute('aria-invalid', 'true');

    return () => {
      control.setAttribute('aria-describedby', describedBy);
      control.removeAttribute('aria-invalid');
    };
  };
</script>

<div class="w-full" data-invalid={error ? '' : undefined} {@attach error ? exposeError : undefined}>
  <Field {label} {description} required={required ? 'indicator' : undefined} invalid={!!error}>
    {@render children()}
    {#if error}<HelperText color="danger"><span id={errorId}>{error}</span></HelperText>{/if}
  </Field>
</div>
