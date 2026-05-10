/** Catalogue of known design-system components the code generator may reference. */
export interface KnownComponent {
  name: string;
  description: string;
  props: string[];
  variants?: string[];
}

export const KNOWN_COMPONENTS: KnownComponent[] = [
  {
    name: 'Button',
    description: 'Primary action button',
    props: ['variant', 'size', 'disabled', 'loading', 'onClick', 'children', 'aria-label'],
    variants: ['primary', 'secondary', 'danger', 'ghost', 'link'],
  },
  {
    name: 'Badge',
    description: 'Status or label badge',
    props: ['variant', 'size', 'children'],
    variants: ['success', 'danger', 'warning', 'info', 'neutral', 'pending'],
  },
  {
    name: 'Card',
    description: 'Content container with elevation',
    props: ['padding', 'shadow', 'bordered', 'className', 'children'],
  },
  {
    name: 'Spinner',
    description: 'Loading indicator',
    props: ['size', 'color', 'aria-label'],
    variants: ['sm', 'md', 'lg'],
  },
  {
    name: 'Skeleton',
    description: 'Placeholder for loading content',
    props: ['width', 'height', 'borderRadius', 'className'],
  },
  {
    name: 'Input',
    description: 'Text input field',
    props: ['value', 'onChange', 'placeholder', 'disabled', 'error', 'label', 'hint', 'required', 'aria-describedby'],
  },
  {
    name: 'Select',
    description: 'Dropdown select field',
    props: ['value', 'onChange', 'options', 'disabled', 'error', 'label', 'placeholder'],
  },
  {
    name: 'Checkbox',
    description: 'Checkbox input',
    props: ['checked', 'onChange', 'disabled', 'label', 'aria-label'],
  },
  {
    name: 'Modal',
    description: 'Dialog overlay',
    props: ['isOpen', 'onClose', 'title', 'children', 'size', 'aria-labelledby', 'aria-describedby'],
    variants: ['sm', 'md', 'lg', 'xl'],
  },
  {
    name: 'Table',
    description: 'Data table with optional sorting',
    props: ['columns', 'data', 'onSort', 'sortKey', 'sortDirection', 'onRowClick', 'loading', 'emptyMessage'],
  },
  {
    name: 'Pagination',
    description: 'Page navigation control',
    props: ['page', 'pageSize', 'total', 'onPageChange', 'onPageSizeChange', 'pageSizeOptions'],
  },
  {
    name: 'Stepper',
    description: 'Multi-step progress indicator',
    props: ['steps', 'currentStep', 'onStepClick'],
  },
  {
    name: 'FileUpload',
    description: 'Drag-and-drop file upload zone',
    props: ['accept', 'maxSize', 'multiple', 'onUpload', 'onError', 'label', 'hint'],
  },
  {
    name: 'Tooltip',
    description: 'Hover information tooltip',
    props: ['content', 'placement', 'children'],
  },
  {
    name: 'Alert',
    description: 'Inline alert/banner',
    props: ['variant', 'title', 'children', 'onClose', 'closable'],
    variants: ['success', 'danger', 'warning', 'info'],
  },
  {
    name: 'EmptyState',
    description: 'Placeholder for empty data views',
    props: ['icon', 'title', 'description', 'action'],
  },
];

export const KNOWN_COMPONENT_NAMES = new Set(KNOWN_COMPONENTS.map((c) => c.name));

export function formatComponentsForPrompt(): string {
  return KNOWN_COMPONENTS.map(
    (c) =>
      `- **${c.name}**: ${c.description}` +
      `\n  Props: ${c.props.join(', ')}` +
      (c.variants ? `\n  Variants: ${c.variants.join(', ')}` : ''),
  ).join('\n');
}
