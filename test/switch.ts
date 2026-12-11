// userEvent cannot toggle a React Native Switch, so this is the one place tests fire an event directly.
// oxlint-disable-next-line no-restricted-imports
import { fireEvent, screen } from '@testing-library/react-native';

export async function setSwitchValue(testID: string, value: boolean) {
  await fireEvent(screen.getByTestId(testID), 'valueChange', value);
}
