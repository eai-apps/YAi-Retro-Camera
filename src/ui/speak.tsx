import React from 'react';
import { Alert as SystemAlert, AlertButton, AlertOptions, Pressable as SystemPressable, PressableProps, TextInput as SystemInput, TextInputProps, View } from 'react-native';
import { tr } from '../i18n';

/** Buttons, fields and dialogs that speak the chosen language. */
export const Pressable = React.forwardRef<View, PressableProps>((p, ref) => <SystemPressable ref={ref} {...p} accessibilityLabel={p.accessibilityLabel && tr(p.accessibilityLabel)}/>);
export const TextInput = React.forwardRef<SystemInput, TextInputProps>((p, ref) => <SystemInput ref={ref} {...p} accessibilityLabel={p.accessibilityLabel && tr(p.accessibilityLabel)} placeholder={p.placeholder && tr(p.placeholder)}/>);
export const Alert = { alert: (title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) => SystemAlert.alert(tr(title), message && tr(message), buttons?.map(b => ({ ...b, text: b.text && tr(b.text) })), options) };
/** Children of a text: neighbouring pieces are one phrase. */
export const phrase = (children: React.ReactNode): React.ReactNode => {
    if (typeof children === 'string') return tr(children);
    if (Array.isArray(children) && children.every(c => c === null || c === undefined || typeof c === 'string' || typeof c === 'number' || typeof c === 'boolean')) return tr(children.filter(c => c !== null && c !== undefined && typeof c !== 'boolean').join(''));
    return Array.isArray(children) ? React.Children.map(children, c => typeof c === 'string' ? tr(c) : c) : children;
};
