/**
 * A search field in a dialog. The group is the field, so the group wears the dialog's focus outline
 * (dist/modal-surfaces.css) while its input, which has no edge of its own, shows none.
 */
export const fieldFocus =
  "has-[[data-slot=input-group-control]:focus-visible]:outline-solid has-[[data-slot=input-group-control]:focus-visible]:outline-2 has-[[data-slot=input-group-control]:focus-visible]:-outline-offset-2 has-[[data-slot=input-group-control]:focus-visible]:outline-[color:var(--primary-hi,var(--primary))]";
