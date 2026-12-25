import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from './speak';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aspect } from '../engine/effect';
import { FilmSettings, stopFilm } from '../features/filmExport';
import { Shot } from '../features/lab';
import { buildMiniFilm, copyForCutting, defaultMiniFilm, filmFromShots, MiniFilm, tempos } from '../features/miniFilm';
import { RecordedChunk, shownMs } from '../recorder/types';
import { Awake, cutNames, FilmPlayer, Words } from './CutScreen';
import { Busy, Button, Chip, Chips, clock, Field, Page, plural, T, table } from './kit';
import { CameraStrip, MusicPicker, Sliding } from './Tuning';

const problem = (e: unknown) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e));
/** Photos picked in the laboratory become a film with music. */
export function MiniFilmPage({ shots, film: base, current, onClose, onCut }: { shots: Shot[] | null; film: FilmSettings; current: string; onClose: () => void; onCut: (items: Omit<RecordedChunk, 'id'>[]) => Promise<void> }) {
    const insets = useSafeAreaInsets();
    const [film, setFilm] = useState<MiniFilm>(() => defaultMiniFilm(current));
    const [progress, setProgress] = useState(-1);
    const [made, setMade] = useState('');
    const [copying, setCopying] = useState(false);
    const set = (patch: Partial<MiniFilm>) => setFilm(f => ({ ...f, ...patch }));
    useEffect(() => { if (shots) setMade(''); }, [shots]);
    const list = shots ?? [], chunks = filmFromShots(list, film), length = chunks.reduce((a, c) => a + shownMs(c), 0);
    const build = async () => { setProgress(0); try { setMade((await buildMiniFilm(list, film, base, setProgress)).outputUri); } catch (e) { problem(e); } finally { setProgress(-1); } };
    const cut = async () => { setCopying(true); try { await onCut(await copyForCutting(chunks)); } catch (e) { problem(e); } finally { setCopying(false); } };
    return <Page visible={!!shots} title={made ? 'Фильм готов' : 'Мини-фильм'} onClose={made ? () => setMade('') : onClose}>
        {made ? <FilmPlayer uri={made} moreIcon="options-outline" moreLabel="Переделать" onMore={() => setMade('')}/> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.strip} contentContainerStyle={{ paddingHorizontal: 14, gap: 6 }}>{list.map((x, i) => <View key={`${x.id}${i}`} style={s.frame}><Image source={{ uri: x.printUri }} style={StyleSheet.absoluteFill} resizeMode="cover"/></View>)}</ScrollView>
            <View style={{ paddingHorizontal: 18 }}>
                <T size={16} color={table.soft} style={{ marginTop: 12 }}>{plural(list.length, 'снимок', 'снимка', 'снимков')}, фильм на {clock(length)}</T>
                <Field label="Темп"><Chips>{tempos.map(t => <Chip key={t.id} label={t.label} on={film.tempo === t.id} onPress={() => set({ tempo: t.id })}/>)}</Chips></Field>
                <Field label="Плёнка"><Chips><Chip label="Как снято" on={film.look === 'own'} onPress={() => set({ look: 'own' })}/><Chip label="Вперемешку" on={film.look === 'mixed'} onPress={() => set({ look: 'mixed' })}/><Chip label="Одна на всех" on={film.look === 'one'} onPress={() => set({ look: 'one' })}/></Chips></Field>
            </View>
            {film.look === 'one' && <View style={{ marginTop: 8 }}><CameraStrip value={film.cameraId} prefix="Фильм на" onPick={cameraId => set({ cameraId })}/></View>}
            <View style={{ paddingHorizontal: 18 }}>
                <Field label="Музыка"><MusicPicker plan={film.plan} onChange={patch => set({ plan: { ...film.plan, ...patch } })}/></Field>
                {film.tempo !== 'stop' && <><Field label="Движение"><Chips><Chip label="Кадр плывёт" on={film.moving} onPress={() => set({ moving: true })}/><Chip label="Стоит" on={!film.moving} onPress={() => set({ moving: false })}/></Chips></Field>
                    <Field label="Переходы"><Sliding>{cutNames.map(c => <Chip key={c.id} label={c.label} on={film.cut === c.id} onPress={() => set({ cut: c.id })}/>)}</Sliding></Field></>}
                <Field label="Формат"><Chips>{([['9:16', '9:16 для Reels'], ['3:4', '3:4'], ['1:1', 'Квадрат'], ['16:9', '16:9']] as [Aspect, string][]).map(([id, label]) => <Chip key={id} label={label} on={film.aspect === id} onPress={() => set({ aspect: id })}/>)}</Chips></Field>
                <Field label="Титры"><Words label="Название в начале" value={film.plan.title ?? ''} onDone={title => set({ plan: { ...film.plan, title } })}/><Words label="Надпись в конце" value={film.plan.finale ?? ''} onDone={finale => set({ plan: { ...film.plan, finale } })}/></Field>
                <Button tone="line" icon="cut-outline" label="Перенести на монтажный стол" style={{ marginTop: 14 }} onPress={() => { void cut(); }}/>
            </View>
        </ScrollView>}
        {!made && <View style={[s.dock, { paddingBottom: insets.bottom + 12 }]}><Button icon="film-outline" label="Собрать мини-фильм" disabled={progress >= 0 || !list.length} onPress={() => { void build(); }}/></View>}
        {progress >= 0 && <><Awake/><Busy label="Собираем мини-фильм" value={progress} onCancel={() => { void stopFilm(); }}/></>}
        {copying && <Busy label="Переносим"/>}
    </Page>;
}
const s = StyleSheet.create({
    strip: { backgroundColor: '#FFFFFF0D', paddingVertical: 14, flexGrow: 0 },
    frame: { width: 78, height: 104, borderRadius: 12, borderWidth: 1.5, borderColor: '#FFFFFF40', overflow: 'hidden', backgroundColor: '#262A34' },
    dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, backgroundColor: '#0E1016F2', borderTopWidth: 1, borderTopColor: table.line },
});
