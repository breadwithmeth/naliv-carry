import { useCourierStore } from '../store/courierStore'

/**
 * Есть ли у курьера особое право (приходит в профиле /courier/auth/profile).
 * undefined — профиль ещё не загружен.
 */
export function useCourierPermission(permission: string): boolean | undefined {
  return useCourierStore((state) => (state.profile ? (state.profile.permissions ?? []).includes(permission) : undefined))
}
