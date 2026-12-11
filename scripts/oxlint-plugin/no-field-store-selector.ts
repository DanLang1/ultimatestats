import { defineRule, type ESTree } from '@oxlint/plugins';

const STORE_HOOK_NAME = /^use[A-Z]\w*Store$/;
const TRACKED_STORE_HOOK_NAME = /^useTracked[A-Z]\w*Store$/;

type Selector = ESTree.ArrowFunctionExpression | ESTree.Function;

/** The selector's result: its expression body, or the argument of its only statement. */
function returnedExpression(selector: Selector) {
  const { body } = selector;
  if (!body) return undefined;
  if (body.type !== 'BlockStatement') return body;
  const [onlyStatement, ...otherStatements] = body.body;
  if (onlyStatement?.type !== 'ReturnStatement' || otherStatements.length > 0) return undefined;
  return onlyStatement.argument ?? undefined;
}

/** `state.score` or `state['score']`, where `state` is the selector's parameter. */
function isFieldOf(expression: ESTree.Expression | undefined, paramName: string) {
  if (expression?.type !== 'MemberExpression' || expression.optional) return false;
  if (expression.object.type !== 'Identifier' || expression.object.name !== paramName) return false;
  if (!expression.computed) return expression.property.type === 'Identifier';
  return expression.property.type === 'Literal' && typeof expression.property.value === 'string';
}

/** `(state) => state.score`, or `({ score }) => score`. */
function isFieldSelector(selector: Selector) {
  const [param, ...otherParams] = selector.params;
  if (!param || otherParams.length > 0) return false;
  const returned = returnedExpression(selector);
  if (param.type === 'Identifier') return isFieldOf(returned, param.name);
  if (param.type !== 'ObjectPattern' || returned?.type !== 'Identifier') return false;
  return param.properties.some(
    (property) =>
      property.type === 'Property' &&
      property.value.type === 'Identifier' &&
      property.value.name === returned.name,
  );
}

/** `useShallow((state) => ({ a: state.a, b: state.b }))`: an object of raw fields only. */
function isShallowFieldsSelector(selector: Selector) {
  const [param, ...otherParams] = selector.params;
  if (param?.type !== 'Identifier' || otherParams.length > 0) return false;
  const returned = returnedExpression(selector);
  if (returned?.type !== 'ObjectExpression' || returned.properties.length === 0) return false;
  return returned.properties.every(
    (property) => property.type === 'Property' && isFieldOf(property.value, param.name),
  );
}

function isSelectorFunction(node: ESTree.Node | undefined): node is Selector {
  return node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';
}

export default defineRule({
  meta: {
    type: 'suggestion',
    docs: {
      description: "read raw Zustand store fields through the store's tracked hook",
      recommended: true,
    },
    schema: [],
    messages: {
      fieldSelector:
        "Destructure raw fields from the store's tracked hook instead: const { field } = {{trackedName}}(). Keep a {{name}} selector only when it computes a value.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'Identifier' || !STORE_HOOK_NAME.test(callee.name)) return;
        if (TRACKED_STORE_HOOK_NAME.test(callee.name)) return;
        if (node.arguments.length !== 1) return;

        const [argument] = node.arguments;
        const isShallowCall =
          argument.type === 'CallExpression' &&
          argument.callee.type === 'Identifier' &&
          argument.callee.name === 'useShallow' &&
          argument.arguments.length === 1;
        const readsRawFields = isShallowCall
          ? isSelectorFunction(argument.arguments[0]) &&
            isShallowFieldsSelector(argument.arguments[0])
          : isSelectorFunction(argument) && isFieldSelector(argument);
        if (!readsRawFields) return;

        const trackedName = `useTracked${callee.name.slice('use'.length)}`;
        context.report({
          node,
          messageId: 'fieldSelector',
          data: { name: callee.name, trackedName },
        });
      },
    };
  },
});
