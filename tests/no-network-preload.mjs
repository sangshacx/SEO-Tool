// Prevent unmocked provider/network calls in the test suite. Tests may install explicit mocks.
globalThis.fetch=async()=>{throw new Error("Integration test blocked unmocked network fetch");};