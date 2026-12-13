import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { ShareConfirmModalContent } from '@/components/ui/ShareConfirmModalContent';
import { REMOTE_VERSION_QUERY_KEY } from '@/hooks/useRemoteVersionCheck';
import { createTestQueryClient, renderScreen } from '@/test/render';
import { setSwitchValue } from '@/test/switch';

function renderShareConfirm(canIncludeNotes: boolean) {
  const onConfirm = jest.fn().mockResolvedValue('https://u-stat.app/s/advanced-game/abc123');
  return {
    onConfirm,
    render: () =>
      renderScreen(
        <ShareConfirmModalContent
          onConfirm={onConfirm}
          canIncludeNotes={canIncludeNotes}
          errorMessage="Upload failed"
          onCancel={jest.fn()}
        />,
      ),
  };
}

it('shares without notes unless the sender turns on Include notes', async () => {
  const { onConfirm, render } = renderShareConfirm(true);
  await render();
  const user = userEvent.setup();

  expect(screen.getByTestId('share-include-notes-switch')).toHaveProp('value', false);
  await user.press(screen.getByText('Proceed'));
  await waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ includeNotes: false }));
});

it('shares notes after the sender turns on Include notes', async () => {
  const { onConfirm, render } = renderShareConfirm(true);
  await render();
  const user = userEvent.setup();

  await setSwitchValue('share-include-notes-switch', true);
  expect(screen.getByText(/names, lines, stats, and notes\./)).toBeVisible();
  await user.press(screen.getByText('Proceed'));
  await waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ includeNotes: true }));
});

it('hides Include notes when the shared games have no notes', async () => {
  const { render } = renderShareConfirm(false);
  await render();

  expect(screen.queryByText('Include notes')).toBeNull();
});

it('offers the store instead of sharing when an update is required', async () => {
  const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(REMOTE_VERSION_QUERY_KEY, {
    hasUpdate: true,
    latestVersion: '3.0.0',
    isUpdateRequired: true,
  });
  const onConfirm = jest.fn();
  await renderScreen(
    <ShareConfirmModalContent
      onConfirm={onConfirm}
      errorMessage="Upload failed"
      onCancel={jest.fn()}
    />,
    { queryClient },
  );

  expect(screen.getByText('Update required')).toBeVisible();
  expect(screen.queryByText('Proceed')).not.toBeOnTheScreen();

  await userEvent.setup().press(screen.getByTestId('share-update-required-button'));
  expect(openUrl).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
});
