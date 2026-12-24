export const isEnabled = false, isEmbeddedLaunch = true;
export const useUpdates = () => ({ isUpdatePending: new URLSearchParams(location.search).has('update'), isDownloading: false, isChecking: false });
export const checkForUpdateAsync = async () => ({ isAvailable: false });
export const fetchUpdateAsync = async () => undefined;
export const reloadAsync = async () => location.reload();
