import { defineRule } from '@oxlint/plugins';

const STORE_HOOK_NAME = /^use[A-Z]\w*Store$/;
// Hooks from createTrackedStoreHook track the fields a component reads, so they take no selector.
const TRACKED_STORE_HOOK_NAME = /^useTracked[A-Z]\w*Store$/;

export default defineRule({
  meta: {
    type: 'suggestion',
    docs: {
      description: 'require a selector when reading a Zustand store hook',
      recommended: true,
    },
    schema: [],
    messages: {
      missingSelector:
        "'{{name}}()' subscribes to the whole store and re-renders on every write. Destructure fields from the store's tracked hook (useTracked…Store from createTrackedStoreHook), or pass a selector that computes a value.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'Identifier' || !STORE_HOOK_NAME.test(callee.name)) return;
        if (TRACKED_STORE_HOOK_NAME.test(callee.name)) return;
        if (node.arguments.length > 0) return;

        context.report({ node, messageId: 'missingSelector', data: { name: callee.name } });
      },
    };
  },
});
