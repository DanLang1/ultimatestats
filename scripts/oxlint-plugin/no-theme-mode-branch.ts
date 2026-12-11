import { defineRule, type ESTree } from '@oxlint/plugins';

const COMPARISON_OPERATORS = new Set(['===', '!==', '==', '!=']);

function isThemeMode(node: ESTree.Node) {
  if (node.type === 'Identifier') return node.name === 'themeMode';
  if (node.type === 'MemberExpression') {
    return node.property.type === 'Identifier' && node.property.name === 'themeMode';
  }
  return false;
}

export default defineRule({
  meta: {
    type: 'suggestion',
    docs: {
      description: 'disallow styling branches on themeMode; use palette tokens instead',
      recommended: true,
    },
    schema: [],
    messages: {
      noThemeModeBranch:
        "Don't branch on themeMode. Add a palette token with a value per theme in theme/theme.ts and read it from palette, or use one value for both themes.",
    },
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (!COMPARISON_OPERATORS.has(node.operator)) return;
        if (!isThemeMode(node.left) && !isThemeMode(node.right)) return;

        context.report({ node, messageId: 'noThemeModeBranch' });
      },
      SwitchStatement(node) {
        if (!isThemeMode(node.discriminant)) return;

        context.report({ node: node.discriminant, messageId: 'noThemeModeBranch' });
      },
    };
  },
});
