// Address book photos are available in the native app.
export const copyContactPhoto: (userId: string, source?: string) => Promise<string | undefined> = async () => undefined;
export const contactPhotoUri: (userId: string, name?: string) => string | undefined = () => undefined;
export const deleteContactPhoto: (userId: string, name?: string) => void = () => {};
