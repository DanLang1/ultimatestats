import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import BasicScoreboard from '@/app/(main)/(hub)/(game)/scoreboard';
import LineEditorScreen from '@/app/(main)/line-editor';
import { useGameStore } from '@/store/basic/gameStore';
import { useSavedBasicGamesStore } from '@/store/basic/savedGamesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { arrangeBasicGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';
import { resetMockRouter, setMockPathname } from '@/test/mocks/expoRouter';
import { renderScreen } from '@/test/render';
import { setWindow } from '@/test/window';

beforeEach(async () => {
  resetAllStores();
  resetMockRouter();
  await AsyncStorage.clear();
  setMockPathname('/scoreboard');
});

it('shows the last point on the between-points panel after a goal and starts the next point from it', async () => {
  arrangeBasicGame({ statTrackingEnabled: true });
  useGameStore.setState({
    possession: 'team2',
    startingPossession: 'team2',
    currentPointStartTime: Date.now() - 70_000,
  });
  const user = userEvent.setup();
  await renderScreen(<BasicScoreboard />);
  expect(screen.queryByTestId('between-points-page')).not.toBeOnTheScreen();

  await user.press(screen.getByLabelText('Score for Rivals'));

  const panel = screen.getByTestId('between-points-page');
  expect(within(panel).getByText('Point 2')).toBeVisible();
  expect(within(panel).getByTestId('between-points-next-point')).toHaveTextContent(
    'NextPoint 2We receive',
  );
  expect(screen.getByTestId('scoreboard-team2-score')).toHaveTextContent('1');
  expect(within(panel).getByTestId('between-points-last-point')).toHaveTextContent(
    'Opp hold · 1m 10s',
  );
  expect(router.push).not.toHaveBeenCalled();

  await user.press(screen.getByLabelText('Score for Windchill'));
  await user.press(screen.getByLabelText('Score for Rivals'));
  expect(useGameStore.getState()).toMatchObject({ team1Score: 0, team2Score: 1 });
  expect(screen.queryByTestId('stat-entry-overlay')).not.toBeOnTheScreen();
  expect(screen.getByText('Start the point first')).toBeVisible();

  await user.press(within(panel).getByText('Start point'));

  expect(screen.queryByTestId('between-points-page')).not.toBeOnTheScreen();
  expect(useGameStore.getState().currentPointStartTime).not.toBeNull();
  expect(screen.getByLabelText('Score for Windchill')).toBeEnabled();
});

it('runs a timeout from the panel and returns to the live point when the goal is undone', async () => {
  arrangeBasicGame({ statTrackingEnabled: true });
  useGameStore.setState({ currentPointStartTime: Date.now() - 30_000 });
  const user = userEvent.setup();
  await renderScreen(<BasicScoreboard />);
  await user.press(screen.getByLabelText('Score for Windchill'));
  await user.press(screen.getByTestId('player-chip-Alex'));
  await user.press(screen.getByTestId('player-chip-Blair'));
  expect(screen.getByTestId('between-points-last-point')).toHaveTextContent(
    'Clean hold · 30s · Blair → Alex',
  );

  await user.press(screen.getByLabelText('Use timeout 1 for Rivals'));
  expect(useGameStore.getState().team2Timeouts[0]).toBe(false);
  expect(screen.getByLabelText('Use timeout 1 for Rivals')).toBeDisabled();
  expect(router.push).not.toHaveBeenCalled();
  const timeout = screen.getByTestId('pending-timeout');
  expect(timeout).toHaveTextContent(/^TimeoutRivals/);
  expect(within(timeout).getByTestId('pending-timeout-countdown')).toBeVisible();
  expect(screen.getByTestId('between-points-next-point')).toHaveTextContent('NextPoint 2We pull');

  await user.press(screen.getByText('End timeout'));
  expect(useGameStore.getState().pendingTimeoutModal).toBe(false);
  expect(screen.queryByTestId('pending-timeout')).not.toBeOnTheScreen();

  await user.press(screen.getByLabelText('Undo last action'));
  await user.press(screen.getByLabelText('Undo last action'));

  expect(screen.queryByTestId('between-points-page')).not.toBeOnTheScreen();
  expect(useGameStore.getState()).toMatchObject({ team1Score: 0, currentPoint: 1 });
  expect(useGameStore.getState().currentPointStartTime).not.toBeNull();
});

it('ends a pending timeout when the next point starts', async () => {
  arrangeBasicGame({ statTrackingEnabled: true });
  const user = userEvent.setup();
  await renderScreen(<BasicScoreboard />);
  await user.press(screen.getByLabelText('Use timeout 1 for Windchill'));
  expect(screen.getByTestId('pending-timeout')).toBeVisible();

  await user.press(screen.getByText('Start point'));

  expect(useGameStore.getState()).toMatchObject({ pendingTimeoutModal: false });
  expect(useGameStore.getState().currentPointStartTime).not.toBeNull();
});

it('docks the panel under the scoreboard in landscape with the game controls and Start point', async () => {
  await setWindow('landscape');
  arrangeBasicGame({ statTrackingEnabled: true });
  const user = userEvent.setup();
  await renderScreen(<BasicScoreboard />);

  const panel = screen.getByTestId('between-points-page');
  expect(within(panel).getByText('Point 1')).toBeVisible();
  expect(screen.getByLabelText('Undo last action')).toBeVisible();
  await user.press(within(panel).getByText('Start point'));

  expect(useGameStore.getState().currentPointStartTime).not.toBeNull();
});

describe('a game decided between points', () => {
  const gameCompleteRedirect = [
    '/game-complete',
    { relativeToDirectory: undefined, withAnchor: undefined },
  ];

  it('finishes when the winning goal is scored and opens Game Complete', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({
      gameTo: 2,
      baseGameTo: 2,
      autoHalftimeEnabled: false,
      team2Score: 1,
      currentPoint: 2,
      possession: 'team2',
      currentPointStartTime: Date.now(),
    });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    await user.press(screen.getByLabelText('Score for Rivals'));

    await waitFor(() => expect(useGameStore.getState().currentGameStatus).toBe('finished'));
    expect(useGameStore.getState().isPostGameFlowPending).toBe(true);
    expect(useSavedBasicGamesStore.getState().savedGames).toHaveLength(1);
    expect(router.replace).toHaveBeenCalledWith(...gameCompleteRedirect);
  });

  it('keeps the next point playable when the hard cap expires between points with a team ahead', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({
      team1Score: 3,
      team2Score: 2,
      currentPoint: 6,
      timerTimeLeft: 30,
      timerEndTime: Date.now() - 1000,
    });
    await renderScreen(<BasicScoreboard />);

    await waitFor(() => expect(useGameStore.getState().timerTimeLeft).toBe(0));
    expect(screen.getByText('Point 6')).toBeVisible();
    expect(screen.getByLabelText('Start point')).toBeVisible();
    expect(useGameStore.getState().currentGameStatus).toBe('inProgress');
  });

  it('finishes on the goal of a point played after the hard cap expired', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({
      team1Score: 2,
      team2Score: 2,
      currentPoint: 5,
      timerTimeLeft: 0,
      possession: 'team2',
      currentPointStartTime: Date.now(),
    });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    await user.press(screen.getByLabelText('Score for Rivals'));

    await waitFor(() => expect(useGameStore.getState().currentGameStatus).toBe('finished'));
    expect(router.replace).toHaveBeenCalledWith(...gameCompleteRedirect);
  });

  it('keeps a tied game on the panel for universe point when the hard cap expires', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({
      team1Score: 2,
      team2Score: 2,
      currentPoint: 5,
      timerTimeLeft: 30,
      timerEndTime: Date.now() - 1000,
    });
    await renderScreen(<BasicScoreboard />);

    await waitFor(() => expect(useGameStore.getState().timerTimeLeft).toBe(0));
    expect(screen.getByText('Point 5')).toBeVisible();
    expect(screen.getByLabelText('Start point')).toBeVisible();
    expect(useGameStore.getState().currentGameStatus).toBe('inProgress');
  });

  it('holds undo, timeouts and taps while the winning goal saves', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({
      currentGameId: null,
      gameTo: 2,
      baseGameTo: 2,
      autoHalftimeEnabled: false,
      team2Score: 1,
      currentPoint: 2,
      possession: 'team2',
      currentPointStartTime: Date.now(),
    });
    const device = jest.requireMock<typeof import('@/test/mocks/expoSqlite')>('expo-sqlite');
    const db = await device.openDatabaseAsync('ultimatestats_basic_games.db');
    const saveTransaction = db.withTransactionAsync.bind(db);
    let releaseSave = () => {};
    const heldSave = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const slowSave = jest.spyOn(db, 'withTransactionAsync').mockImplementationOnce(async (task) => {
      await heldSave;
      await saveTransaction(task);
    });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    await user.press(screen.getByLabelText('Score for Rivals'));

    expect(screen.getByText('Game over')).toBeVisible();
    expect(screen.getByLabelText('Saving…')).toBeDisabled();
    expect(screen.getByLabelText('Undo last action')).toBeDisabled();
    expect(screen.getByLabelText('Use timeout 1 for Rivals')).toBeDisabled();
    await user.press(screen.getByLabelText('Saving…'));

    releaseSave();
    await waitFor(() => expect(useGameStore.getState().currentGameStatus).toBe('finished'));
    expect(useSavedBasicGamesStore.getState().savedGames).toHaveLength(1);
    // The database outlives this test, so the spy would too.
    slowSave.mockRestore();
  });

  it('offers Finish game on an unsaved game that reached its total, and retries a failed save', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({
      gameTo: 3,
      baseGameTo: 3,
      team1Score: 3,
      team2Score: 2,
      currentPoint: 6,
    });
    const device = jest.requireMock<typeof import('@/test/mocks/expoSqlite')>('expo-sqlite');
    const db = await device.openDatabaseAsync('ultimatestats_basic_games.db');
    const failingSave = jest
      .spyOn(db, 'withTransactionAsync')
      .mockRejectedValueOnce(new Error('disk full'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    expect(screen.getByText('Game over')).toBeVisible();
    expect(useGameStore.getState().currentGameStatus).toBe('inProgress');
    await user.press(screen.getByLabelText('Finish game'));

    expect(await screen.findByText('Game not saved')).toBeVisible();
    await user.press(screen.getByText('Cancel'));
    await user.press(screen.getByLabelText('Finish game'));

    await waitFor(() => expect(useGameStore.getState().currentGameStatus).toBe('finished'));
    // The database outlives this test, so the spy would too.
    failingSave.mockRestore();
  });
});

describe('with line calling on', () => {
  beforeEach(() => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useSettingsStore.setState({ lineCallingEnabled: true, numPlayers: 2 });
  });

  it('offers Set line in place of Start point until the next point has a line', async () => {
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    const panel = screen.getByTestId('between-points-page');
    expect(within(panel).getByText('Point 1')).toBeVisible();
    expect(within(panel).queryByTestId('between-points-start')).not.toBeOnTheScreen();
    expect(within(panel).queryByTestId('between-points-edit-line')).not.toBeOnTheScreen();
    await user.press(screen.getByLabelText('Score for Rivals'));
    expect(screen.getByText('Set the line first')).toBeVisible();
    await user.press(within(panel).getByTestId('between-points-set-line'));

    expect(router.push).toHaveBeenCalledWith('/line-editor');
    expect(useGameStore.getState().currentPointStartTime).toBeNull();
  });

  it('returns to the panel after confirming a line, and Start point starts the point', async () => {
    const user = userEvent.setup();
    const { unmount: closeLineEditor } = await renderScreen(<LineEditorScreen />);
    await user.press(screen.getByTestId('player-chip-Alex'));
    await user.press(screen.getByTestId('player-chip-Blair'));
    await user.press(screen.getByLabelText('Confirm line'));

    expect(router.dismissTo).toHaveBeenCalledWith('/scoreboard');
    await waitFor(() => expect(useGameStore.getState().pointLines).toHaveLength(1));
    expect(useGameStore.getState().currentPointStartTime).toBeNull();

    await closeLineEditor();
    await renderScreen(<BasicScoreboard />);
    expect(screen.getByLabelText('Edit line')).toBeVisible();
    expect(screen.queryByTestId('between-points-set-line')).not.toBeOnTheScreen();
    await user.press(screen.getByTestId('between-points-start'));

    expect(useGameStore.getState().currentPointStartTime).not.toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('returns to the panel with no line after a skip, and Start point starts the point', async () => {
    const user = userEvent.setup();
    const { unmount: closeLineEditor } = await renderScreen(<LineEditorScreen />);
    await user.press(screen.getByLabelText('Skip line selection'));

    expect(router.dismissTo).toHaveBeenCalledWith('/scoreboard');
    await waitFor(() => expect(useGameStore.getState().lineSkippedForNextPoint).toBe(true));
    expect(useGameStore.getState().currentPointStartTime).toBeNull();

    await closeLineEditor();
    await renderScreen(<BasicScoreboard />);
    await user.press(screen.getByLabelText('Set line'));
    expect(router.push).toHaveBeenCalledWith('/line-editor');
    await user.press(screen.getByTestId('between-points-start'));

    expect(useGameStore.getState()).toMatchObject({ pointLines: [], currentPoint: 1 });
    expect(useGameStore.getState().currentPointStartTime).not.toBeNull();
  });

  it('asks for the line again on the point after a skipped one', async () => {
    useGameStore.setState({
      lineSkippedForNextPoint: true,
      possession: 'team2',
      currentPointStartTime: Date.now(),
    });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    await user.press(screen.getByLabelText('Score for Rivals'));

    expect(screen.getByText('Point 2')).toBeVisible();
    expect(screen.getByTestId('between-points-set-line')).toBeVisible();
  });

  it('replaces the line when it is edited before the point starts', async () => {
    const user = userEvent.setup();
    const { unmount: closeLineEditor } = await renderScreen(<LineEditorScreen />);
    await user.press(screen.getByTestId('player-chip-Alex'));
    await user.press(screen.getByTestId('player-chip-Blair'));
    await user.press(screen.getByLabelText('Confirm line'));
    await waitFor(() => expect(useGameStore.getState().pointLines).toHaveLength(1));
    await closeLineEditor();
    useSettingsStore.setState({ numPlayers: 1 });

    const { unmount: closeScoreboard } = await renderScreen(<BasicScoreboard />);
    await user.press(screen.getByTestId('between-points-edit-line'));
    expect(router.push).toHaveBeenCalledWith('/line-editor');
    await closeScoreboard();

    await renderScreen(<LineEditorScreen />);
    expect(screen.getByTestId('player-chip-Alex')).toBeSelected();
    await user.press(screen.getByTestId('player-chip-Alex'));
    await user.press(screen.getByLabelText('Confirm line'));

    await waitFor(() =>
      expect(useGameStore.getState().pointLines).toEqual([
        expect.objectContaining({
          pointNumber: 1,
          playerIds: ['player-blair'],
          isSubstitution: false,
        }),
      ]),
    );
    expect(useGameStore.getState().currentLine).toEqual(['player-blair']);
  });

  it('keeps a pending timeout running while the line is set', async () => {
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);
    await user.press(screen.getByLabelText('Use timeout 1 for Windchill'));
    expect(screen.getByText('End timeout')).toBeVisible();

    await user.press(screen.getByTestId('between-points-set-line'));

    expect(router.push).toHaveBeenLastCalledWith('/line-editor');
    expect(useGameStore.getState().pendingTimeoutModal).toBe(true);
  });
});

describe('a timeout during a point', () => {
  it('docks the timeout under the scoreboard in place of the action bar, and resumes the point', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({ pointTimerEnabled: true, currentPointStartTime: Date.now() - 20_000 });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    await user.press(screen.getByLabelText('Use timeout 1 for Rivals'));

    expect(router.push).not.toHaveBeenCalled();
    const panel = screen.getByTestId('timeout-panel');
    expect(panel).toHaveTextContent(/^TimeoutRivals/);
    expect(screen.queryByTestId('between-points-page')).not.toBeOnTheScreen();
    expect(screen.queryByText('T/A')).not.toBeOnTheScreen();
    // A second timeout cannot be taken while this one runs.
    expect(screen.getByLabelText('Use timeout 1 for Windchill')).toBeDisabled();
    expect(useGameStore.getState().pointTimerPausedElapsed).not.toBeNull();
    const { timeoutTimeLeft: defaultTimeoutSeconds } = useGameStore.getState();
    await user.press(screen.getByLabelText('Increase timeout by 10 seconds'));
    expect(useGameStore.getState().timeoutTimeLeft).toBe(defaultTimeoutSeconds + 10);

    await user.press(within(panel).getByText('End timeout'));

    expect(useGameStore.getState()).toMatchObject({
      pendingTimeoutModal: false,
      pointTimerPausedElapsed: null,
    });
    expect(screen.queryByTestId('timeout-panel')).not.toBeOnTheScreen();
    expect(screen.getByText('T/A')).toBeVisible();
  });

  it('shows in a score-only game and holds scoring until End timeout', async () => {
    arrangeBasicGame({ statTrackingEnabled: false });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    await user.press(screen.getByLabelText('Use timeout 1 for Windchill'));
    const panel = screen.getByTestId('timeout-panel');
    expect(panel).toHaveTextContent(/^TimeoutWindchill/);

    await user.press(screen.getByLabelText('Score for Windchill'));

    expect(screen.getByText('End the timeout first')).toBeVisible();
    expect(useGameStore.getState()).toMatchObject({ team1Score: 0, pendingTimeoutModal: true });

    await user.press(within(panel).getByText('End timeout'));
    await user.press(screen.getByLabelText('Score for Windchill'));

    expect(useGameStore.getState()).toMatchObject({ team1Score: 1, pendingTimeoutModal: false });
    expect(screen.queryByTestId('timeout-panel')).not.toBeOnTheScreen();
  });
});

describe('at halftime', () => {
  it('shows the break on the panel and starts the second half from it', async () => {
    arrangeBasicGame({ statTrackingEnabled: true });
    useGameStore.setState({
      isHalftimeBreak: true,
      gameHalf: 2,
      halftimeEndTime: null,
      halftimeTimeLeft: 420,
      team1Score: 1,
      currentPoint: 2,
      possession: 'team2',
      currentPointStartTime: null,
    });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    const halftime = screen.getByTestId('between-points-halftime');
    expect(within(halftime).getByText('Halftime')).toBeVisible();
    expect(screen.getByTestId('between-points-halftime-countdown')).toHaveTextContent('7:00');
    expect(screen.getByTestId('between-points-next-point')).toHaveTextContent('NextPoint 2We pull');
    expect(screen.getByLabelText('Use timeout 1 for Rivals')).toBeDisabled();
    expect(router.replace).not.toHaveBeenCalled();

    await user.press(screen.getByLabelText('Decrease halftime by one minute'));
    expect(screen.getByTestId('between-points-halftime-countdown')).toHaveTextContent('6:00');
    await user.press(screen.getByLabelText('Score for Rivals'));
    expect(screen.getByText('Start the 2nd half first')).toBeVisible();

    await user.press(screen.getByText('Start 2nd half'));

    expect(useGameStore.getState().isHalftimeBreak).toBe(false);
    expect(useGameStore.getState().currentPointStartTime).not.toBeNull();
    expect(screen.queryByTestId('between-points-page')).not.toBeOnTheScreen();
  });

  it('gives a score-only game the break without a next point, then its one-tap flow back', async () => {
    arrangeBasicGame({ statTrackingEnabled: false });
    useGameStore.setState({
      isHalftimeBreak: true,
      gameHalf: 2,
      halftimeEndTime: null,
      team1Score: 1,
    });
    const user = userEvent.setup();
    await renderScreen(<BasicScoreboard />);

    expect(screen.getByTestId('between-points-halftime')).toBeVisible();
    expect(screen.queryByTestId('between-points-next-point')).not.toBeOnTheScreen();
    await user.press(screen.getByLabelText('Score for Windchill'));
    expect(useGameStore.getState().team1Score).toBe(1);

    await user.press(screen.getByText('Start 2nd half'));

    expect(useGameStore.getState().isHalftimeBreak).toBe(false);
    expect(screen.queryByTestId('between-points-page')).not.toBeOnTheScreen();
    await user.press(screen.getByLabelText('Score for Windchill'));
    expect(useGameStore.getState().team1Score).toBe(2);
  });
});

it('keeps the one-tap flow in score-only games', async () => {
  arrangeBasicGame();
  const user = userEvent.setup();
  await renderScreen(<BasicScoreboard />);

  await user.press(screen.getByLabelText('Score for Rivals'));
  await user.press(screen.getByLabelText('Score for Rivals'));

  expect(useGameStore.getState().team2Score).toBe(2);
  expect(screen.queryByTestId('between-points-page')).not.toBeOnTheScreen();
});
