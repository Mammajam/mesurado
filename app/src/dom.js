// Small DOM helper. Strings become text nodes, never HTML; null and false children are left out.

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  if (props.role) node.setAttribute("role", props.role);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
