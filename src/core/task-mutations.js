export const TASK_SELECTOR =
  'div[class*="RandomTask_randomTask"]:not([data-mwitools-task-mirror="true"])';
export const TASK_DECORATIONS =
  '.mwi-task-insight,.mwi-task-toolbar,.mwi-task-profession-group,.mwi-task-combat-location,.mwi-task-combat-mode,.mwi-task-bg,.mwi-task-merged-note,.mwi-task-merge-toast,.mwi-task-train-planner,.mwi-task-new-badge,[data-mwitools-task-mirror="true"]';

function targetElement({ target }) {
  return target?.nodeType === 1 ? target : target?.parentElement;
}

// Text changes reach the panel through their parent. A native card can also
// arrive inside a new subtree whose parent is outside the panel.
export function hasTaskMutation(
  records,
  selector = TASK_SELECTOR,
  ignored = TASK_DECORATIONS,
) {
  return records.some((record) => {
    const target = targetElement(record);
    if (ignored && target?.closest?.(ignored)) return false;
    const changedNodes = [
      ...(record.addedNodes ?? []),
      ...(record.removedNodes ?? []),
    ].filter((node) => node?.nodeType === 1);
    if (
      ignored &&
      changedNodes.length &&
      changedNodes.every(
        (node) => node.matches?.(ignored) || node.closest?.(ignored),
      )
    )
      return false;
    if (target?.closest?.(selector)) return true;
    return changedNodes.some(
      (node) => node.matches?.(selector) || node.querySelector?.(selector),
    );
  });
}

// Restore a removed decoration only when the same batch did not replace it.
export function lostTaskDecoration(records, selector) {
  const matches = (node) => node?.nodeType === 1 && node.matches?.(selector);
  const removed = records.some((record) => {
    const target = targetElement(record);
    return (
      target?.isConnected &&
      target?.closest?.(TASK_SELECTOR) &&
      [...(record.removedNodes ?? [])].some(matches)
    );
  });
  return (
    removed &&
    !records.some((record) => [...(record.addedNodes ?? [])].some(matches))
  );
}
