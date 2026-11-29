import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';

import GameCompleteScreen from '@/app/(main)/game-complete';
import GameFormatScreen from '@/app/(main)/game-format';
import LineEditorScreen from '@/app/(main)/line-editor';
import LinePresetEditor from '@/app/(main)/line-preset-editor';
import PreGameConfirm from '@/app/(main)/pre-game-confirm';
import SettingsScreen from '@/app/(main)/settings';
import NumberPickerModal from '@/app/(modals)/number-picker-modal';
import { loadAllBasicGames } from '@/lib/basic/savedGameStorage';
import { useGameStore } from '@/store/basic/gameStore';
import { useSavedBasicGamesStore } from '@/store/basic/savedGamesStore';
import { useGameSessionStore } from '@/store/gameSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTutorialStore } from '@/store/tutorialStore';
import { arrangeBasicGame, arrangeCurrentTeam, testTeam } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';
import { resetMockRouter, setMockSearchParams } from '@/test/mocks/expoRouter';
import { renderScreen } from '@/test/render';

describe('basic game routes', () => {
  beforeEach(async () => {
    resetAllStores();
    resetMockRouter();
    await AsyncStorage.clear();
  });

  it('redirects before rendering protected game-format content without an active session', async () => {
    await renderScreen(<GameFormatScreen />);

    expect(router.replace).toHaveBeenCalledWith('/dashboard', {
      relativeToDirectory: undefined,
      withAnchor: undefined,
    });
    expect(screen.queryByText('GAME FORMAT')).not.toBeOnTheScreen();
  });

  it('summarizes the real active basic game format', async () => {
    arrangeBasicGame();

    await renderScreen(<GameFormatScreen />);

    expect(screen.getByText('GAME FORMAT')).toBeVisible();
    expect(screen.getByText('Basic Scoreboard')).toBeVisible();
    expect(screen.getByText('Windchill')).toBeVisible();
    expect(screen.getByText('Rivals')).toBeVisible();
    expect(screen.getByText('Active game setup')).toBeVisible();
  });

  it('starts a fresh basic game from the real pre-game settings', async () => {
    const user = userEvent.setup();
    arrangeBasicGame({ status: 'fresh' });
    useSettingsStore.setState({
      gameTo: 11,
      timeoutsPerHalf: 1,
      autoHalftimeEnabled: false,
      floaterEnabled: false,
      hardCapMins: 100,
    });
    await renderScreen(<PreGameConfirm />);

    expect(screen.getByText('Settings lock once the game starts')).toBeVisible();

    await user.press(screen.getByText('Start Game'));

    expect(useGameStore.getState()).toMatchObject({
      currentGameStatus: 'inProgress',
      gameTo: 11,
      baseGameTo: 11,
      team1Timeouts: [true],
      team2Timeouts: [true],
      autoHalftimeEnabled: false,
      floaterEnabled: false,
      timerTimeLeft: 6000,
      timerEndTime: null,
    });
    expect(router.dismissTo).toHaveBeenCalledWith('/scoreboard');
  });

  it('abandons the unstarted game when backing out of pre-game settings', async () => {
    const user = userEvent.setup();
    arrangeBasicGame({ status: 'fresh' });
    await renderScreen(<PreGameConfirm />);

    await user.press(screen.getByTestId('screen-header-back'));

    expect(useGameSessionStore.getState().activeGameType).toBeNull();
    expect(router.replace).toHaveBeenCalledWith('/dashboard');
  });

  it('finishes a completed game and clears the active session', async () => {
    const user = userEvent.setup();
    arrangeBasicGame({ status: 'finished' });
    useGameStore.setState({ team1Score: 15, team2Score: 12, gameTo: 15 });
    await renderScreen(<GameCompleteScreen />);

    expect(screen.getByText('GAME COMPLETE')).toBeVisible();
    expect(screen.getAllByText('Windchill')).toHaveLength(2);
    expect(screen.getByText('wins the game')).toBeVisible();

    await user.press(screen.getByText('Done'));

    expect(useGameSessionStore.getState().activeGameType).toBeNull();
    expect(router.replace).toHaveBeenCalledWith('/dashboard');
  });

  it('removes the saved record when the winning point is undone, so the live game is the only copy', async () => {
    const user = userEvent.setup();
    arrangeBasicGame({ statTrackingEnabled: true, status: 'finished' });
    useGameStore.setState({ team1Score: 15, team2Score: 12, gameTo: 15 });
    await useGameStore.getState().saveCurrentGame();
    await renderScreen(<GameCompleteScreen />);

    await user.press(screen.getByText('Undo Winning Point'));

    expect(useSavedBasicGamesStore.getState().savedGames).toEqual([]);
    expect(await loadAllBasicGames()).toEqual([]);
    expect(router.replace).toHaveBeenCalledWith('/scoreboard');
  });

  it('resumes a game that was ended early without removing its last point', async () => {
    const user = userEvent.setup();
    arrangeBasicGame({ status: 'finished' });
    useGameStore.setState({ team1Score: 3, team2Score: 1, gameTo: 15 });
    await renderScreen(<GameCompleteScreen />);

    await user.press(screen.getByText('Resume Game'));

    expect(useGameStore.getState()).toMatchObject({
      currentGameStatus: 'inProgress',
      team1Score: 3,
      team2Score: 1,
    });
    expect(useGameSessionStore.getState().activeGameType).toBe('basic');
    expect(router.replace).toHaveBeenCalledWith('/scoreboard');
  });

  it('keeps app preferences in Settings and team management out', async () => {
    await renderScreen(<SettingsScreen />);
    expect(screen.getByText('SETTINGS')).toBeVisible();
    expect(screen.getByText('STAT PREFERENCES')).toBeVisible();
    expect(screen.queryByText('Import from USA Ultimate')).not.toBeOnTheScreen();
    expect(screen.queryByText('My Team')).not.toBeOnTheScreen();
  });

  it('allows a starting ratio with stat tracking off', async () => {
    const user = userEvent.setup();
    arrangeBasicGame({ status: 'fresh' });
    useGameStore.setState({ statTrackingEnabled: false });
    useSettingsStore.setState({ genderRatioEnabled: true, firstPointRatio: null });
    await renderScreen(<PreGameConfirm />);

    expect(screen.getByText('Start Game')).toBeDisabled();
    await user.press(screen.getByText('FMP Majority'));
    expect(screen.getByText('Start Game')).toBeEnabled();
    await user.press(screen.getByText('Start Game'));

    expect(useSettingsStore.getState().firstPointRatio).toBe('more-women');
    expect(router.dismissTo).toHaveBeenCalledWith('/scoreboard');
  });

  it('commits the opponent when starting a scoreboard-only game with the input focused', async () => {
    const user = userEvent.setup();
    arrangeBasicGame({ status: 'fresh' });
    useGameStore.setState({ statTrackingEnabled: false });
    useSettingsStore.setState({ otherSideTeamName: '' });
    await renderScreen(<PreGameConfirm />);
    expect(screen.queryByText('WHO IS RECEIVING?')).not.toBeOnTheScreen();
    await user.press(screen.getByTestId('basic-opponent-name-edit'));
    await user.type(screen.getByTestId('basic-opponent-name-input'), '  New Rivals  ', {
      skipBlur: true,
    });
    await user.press(screen.getByText('Start Game'));
    expect(useGameStore.getState().team2Name).toBe('New Rivals');
    expect(router.dismissTo).toHaveBeenCalledWith('/scoreboard');
  });

  it('handles the empty-line route without replacing its real store hooks', async () => {
    const user = userEvent.setup();
    arrangeBasicGame();
    arrangeCurrentTeam({ ...testTeam, roster: [] });
    await renderScreen(<LineEditorScreen />);

    expect(screen.getByText('No Active Players')).toBeVisible();

    await user.press(screen.getByText('Skip for Now'));

    expect(router.dismissTo).toHaveBeenCalledWith('/scoreboard');
  });

  it('renders the empty line-preset route from the real preset store', async () => {
    arrangeCurrentTeam(testTeam);

    await renderScreen(<LinePresetEditor />);

    expect(screen.getByText('Line Presets')).toBeVisible();
    expect(screen.getByText('No presets yet')).toBeVisible();
  });
});

describe('pre-game settings', () => {
  beforeEach(async () => {
    resetAllStores();
    resetMockRouter();
    await AsyncStorage.clear();
    arrangeBasicGame({ status: 'fresh', statTrackingEnabled: true });
  });

  it.each([
    ['Game To', '11', { gameTo: 11 }],
    ['Hard Cap', '90', { hardCapMins: 90, softCapMins: 15 }],
    ['Soft Cap', '80', { softCapMins: 30 }],
  ] as const)(
    'saves %s through its real number-picker route',
    async (label, value, settingsState) => {
      useSettingsStore.setState({ hardCapMins: 110, softCapMins: 15 });
      const user = userEvent.setup();
      const view = await renderScreen(<PreGameConfirm />);
      await user.press(screen.getByText(label));
      expect(router.push).toHaveBeenCalledWith('/number-picker-modal');
      await view.rerender(<NumberPickerModal />);
      await user.press(screen.getByText('C'));
      for (const digit of value) await user.press(screen.getAllByText(digit).at(-1)!);
      await user.press(screen.getByText('Save'));
      expect(useSettingsStore.getState()).toMatchObject(settingsState);
      expect(router.back).toHaveBeenCalled();
    },
  );

  it('clamps the soft-cap offset when reducing the hard cap below it', async () => {
    useSettingsStore.setState({ hardCapMins: 110, softCapMins: 100 });
    const user = userEvent.setup();
    const view = await renderScreen(<PreGameConfirm />);
    await user.press(screen.getByText('Hard Cap'));
    await view.rerender(<NumberPickerModal />);
    await user.press(screen.getByText('90'));
    await user.press(screen.getByText('Save'));
    expect(useSettingsStore.getState()).toMatchObject({ hardCapMins: 90, softCapMins: 90 });
  });

  it('turns off dependent features when stat tracking and halftime are disabled', async () => {
    useGameStore.setState({ pointTimerEnabled: true });
    useSettingsStore.setState({
      lineCallingEnabled: true,
      autoHalftimeEnabled: true,
      floaterEnabled: true,
    });
    const user = userEvent.setup();
    await renderScreen(<PreGameConfirm />);
    await user.press(screen.getByText('Halftime'));
    expect(useSettingsStore.getState()).toMatchObject({
      autoHalftimeEnabled: false,
      floaterEnabled: false,
    });
    await user.press(screen.getByText('Stat Tracking'));
    expect(screen.queryByText('Line Calling')).not.toBeOnTheScreen();
    expect(screen.queryByText('Point Timer')).not.toBeOnTheScreen();
    expect(useSettingsStore.getState().lineCallingEnabled).toBe(false);
    expect(useGameStore.getState().pointTimerEnabled).toBe(false);
  });

  it('queues the stats tutorial for a first-time user who enables stat tracking', async () => {
    useGameStore.setState({ statTrackingEnabled: false, possession: null });
    const user = userEvent.setup();
    await renderScreen(<PreGameConfirm />);
    await user.press(screen.getByText('Stat Tracking'));
    expect(screen.getByText('Start Game')).toBeDisabled();
    await user.press(screen.getByText('Rivals'));
    await user.press(screen.getByText('Start Game'));
    expect(useGameStore.getState().possession).toBe('team2');
    expect(useTutorialStore.getState().shouldShowStatsTutorialOnNextGameStart).toBe(true);
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/tutorial-stat-intro',
      params: { origin: 'onboarding' },
    });
  });

  it('routes a ready lineup to line calling when the user enables it', async () => {
    useTutorialStore.setState({ hasSeenStatsTutorial: true });
    const user = userEvent.setup();
    await renderScreen(<PreGameConfirm />);
    await user.press(screen.getByText('Point Timer'));
    await user.press(screen.getByText('Line Calling'));
    expect(useGameStore.getState().pointTimerEnabled).toBe(true);
    await user.press(screen.getByText('Set Line'));
    expect(useSettingsStore.getState().lineCallingEnabled).toBe(true);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/line-editor',
      params: { mode: 'first-line' },
    });
  });

  it('un-starts the game when backing out of the first line', async () => {
    useTutorialStore.setState({ hasSeenStatsTutorial: true });
    useGameStore.setState({ possession: null, startingPossession: null });
    useSettingsStore.setState({ lineCallingEnabled: true });
    const user = userEvent.setup();
    const view = await renderScreen(<PreGameConfirm />);
    await user.press(screen.getByText('Rivals'));
    await user.press(screen.getByText('Set Line'));
    expect(useGameStore.getState().currentGameStatus).toBe('inProgress');

    setMockSearchParams({ mode: 'first-line' });
    await view.rerender(<LineEditorScreen />);
    await user.press(screen.getByLabelText('Back'));

    expect(useGameStore.getState()).toMatchObject({
      currentGameStatus: 'fresh',
      possession: null,
      startingPossession: null,
    });
    expect(useGameSessionStore.getState().activeGameType).toBe('basic');
    expect(router.dismissTo).toHaveBeenCalledWith('/pre-game-confirm');
  });

  it('clears pre-game from the stack when skipping the first line', async () => {
    setMockSearchParams({ mode: 'first-line' });
    useGameStore.setState({ currentGameStatus: 'inProgress' });
    const user = userEvent.setup();
    await renderScreen(<LineEditorScreen />);

    await user.press(screen.getByText('Skip'));

    expect(useGameStore.getState().currentGameStatus).toBe('inProgress');
    expect(router.dismissAll).toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/scoreboard');
  });
});
