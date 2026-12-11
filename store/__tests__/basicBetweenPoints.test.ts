import {
  selectIsBetweenPoints,
  selectIsDecidedBetweenPoints,
  useGameStore,
} from '@/store/basic/gameStore';
import { arrangeBasicGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';

beforeEach(() => {
  resetAllStores();
  jest.useFakeTimers({ now: 1_000_000 });
  arrangeBasicGame({ statTrackingEnabled: true });
});

afterEach(() => {
  jest.useRealTimers();
});

it('times the goal that starts halftime, and undoing it returns to the live point', () => {
  const pointStartTime = Date.now() - 70_000;
  useGameStore.setState({
    gameTo: 15,
    baseGameTo: 15,
    autoHalftimeEnabled: true,
    team2Score: 7,
    currentPoint: 8,
    possession: 'team2',
    currentPointStartTime: pointStartTime,
  });

  useGameStore.getState().incrementScore(false);

  expect(useGameStore.getState()).toMatchObject({
    isHalftimeBreak: true,
    currentPointStartTime: null,
    pointStartTimestamps: { 8: pointStartTime },
  });
  expect(useGameStore.getState().events.at(-1)).toMatchObject({
    type: 'goal',
    triggeredHalftime: true,
    elapsedMs: 70_000,
  });

  useGameStore.getState().undoLastAction();

  expect(useGameStore.getState()).toMatchObject({
    isHalftimeBreak: false,
    team2Score: 7,
    currentPointStartTime: pointStartTime,
  });
});

it('is not between points once a goal decides the game, even before the game is finished', () => {
  useGameStore.setState({
    gameTo: 2,
    baseGameTo: 2,
    autoHalftimeEnabled: false,
    team2Score: 1,
    currentPoint: 2,
    possession: 'team2',
    currentPointStartTime: Date.now(),
  });

  useGameStore.getState().incrementScore(false);

  expect(useGameStore.getState()).toMatchObject({
    currentGameStatus: 'inProgress',
    currentPointStartTime: null,
  });
  expect(selectIsBetweenPoints(useGameStore.getState())).toBe(false);
  expect(selectIsDecidedBetweenPoints(useGameStore.getState())).toBe(true);
});

it('keeps the next point playable when the hard cap expires between points with a team ahead', () => {
  useGameStore.setState({
    team1Score: 3,
    team2Score: 2,
    timerTimeLeft: 0,
    currentPointStartTime: null,
  });

  expect(selectIsBetweenPoints(useGameStore.getState())).toBe(true);
  expect(selectIsDecidedBetweenPoints(useGameStore.getState())).toBe(false);
});

it('starts each halftime break with a fresh countdown, even after the break was undone', () => {
  useGameStore.setState({
    gameTo: 15,
    baseGameTo: 15,
    autoHalftimeEnabled: true,
    team2Score: 7,
    currentPoint: 8,
    possession: 'team2',
    currentPointStartTime: Date.now(),
  });
  const { halftimeTimeLeft: defaultBreakSeconds } = useGameStore.getState();
  useGameStore.getState().incrementScore(false);
  useGameStore.getState().setHalftimeTimeLeft(60);
  useGameStore.getState().setHalftimeEndTime(Date.now() + 60_000);

  useGameStore.getState().undoLastAction();
  useGameStore.getState().incrementScore(false);

  expect(useGameStore.getState()).toMatchObject({
    isHalftimeBreak: true,
    halftimeEndTime: null,
    halftimeTimeLeft: defaultBreakSeconds,
  });
});
