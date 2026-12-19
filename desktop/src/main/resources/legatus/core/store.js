export function createStore(initialState) {
  let state = initialState;
  const listeners = new Set();

  const emit = () => {
    for (const listener of listeners) {
      listener(state);
    }
  };

  return {
    getState() {
      return state;
    },
    setState(patch) {
      state = {...state, ...patch};
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
