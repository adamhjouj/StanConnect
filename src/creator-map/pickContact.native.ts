import { requireOptionalNativeModule } from 'expo';
import { Alert, Linking, Platform } from 'react-native';
import { savedLink, socialProfiles } from '../../web/lib/contracts/contact-socials';
import { unnamedContact, type PickedWebContact } from './people';

export const canPickContacts = Platform.OS === 'ios' ? Boolean(requireOptionalNativeModule('ExpoContacts'))
  : Platform.OS === 'android' && Boolean(requireOptionalNativeModule('ExpoContactsNext'));

export async function pickContact(): Promise<PickedWebContact | null> {
  if (Platform.OS === 'android') {
    const { Contact, ContactField, getPermissionsAsync, requestPermissionsAsync } = await import('expo-contacts');
    const current = await getPermissionsAsync();
    const permission = !current.granted && current.canAskAgain ? await requestPermissionsAsync() : current;
    if (!permission.granted) {
      Alert.alert('Allow contacts access', 'Allow contacts access in Settings to link a contact.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings().catch(() => {}) },
      ]);
      return null;
    }
    const contact = await Contact.presentPicker();
    if (!contact) return null;
    const { fullName, urlAddresses } = await contact.getDetails([ContactField.FULL_NAME, ContactField.URL_ADDRESSES]);
    return { id: contact.id, name: fullName?.trim() || unnamedContact,
      photoSource: await contact.getThumbnail().catch(() => null) ?? undefined,
      profiles: socialProfiles((urlAddresses ?? []).flatMap(address => address.url ? [address.url] : [])) };
  }

  // The iOS picker returns the selected record without requiring access to the address book.
  const { presentContactPickerAsync } = await import('expo-contacts/legacy');
  const contact = await presentContactPickerAsync();
  if (!contact) return null;
  const name = [contact.name, contact.nickname, contact.company].find(value => value?.trim())?.trim();
  return { id: contact.id, name: name || unnamedContact, photoSource: contact.image?.uri ?? contact.rawImage?.uri,
    profiles: socialProfiles([
      ...(contact.urlAddresses ?? []).flatMap(address => address.url ? [address.url] : []),
      ...(contact.socialProfiles ?? []).flatMap(profile => savedLink(profile) ?? []),
    ]) };
}
