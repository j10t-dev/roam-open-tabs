// The row under an answer that named things to look at: a button for each, which brings its tab to the front, now and
// whenever the answer is read again; or in words why there is none.

import { Button, Text } from "@earendil-works/elanor-react";
import { useHeld, useMessages, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { type AnswerFootProps, SessionParts, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect, useRef, useState } from "react";
import { type Named, NamedInChat } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./named-row.module.css";
import { openerOf } from "./tab-opener.ts";

/** Roam's own row under an answer, with the answer's tabs above it. */
export function FootWithTabs({ BuiltIn, ...props }: AnswerFootProps) {
	return (
		<>
			<TabsOf answer={props.answer.key} />
			<BuiltIn BuiltIn={BuiltIn} {...props} />
		</>
	);
}

function TabsOf({ answer }: { readonly answer: string }) {
	// An answer's row isn't told its chat: the chat's screen around it says which it is.
	const place = useRef<HTMLSpanElement>(null);
	const [session, setSession] = useState<string>();
	useLayoutEffect(() => {
		setSession(place.current?.closest("[data-coding-session]")?.getAttribute("data-coding-session") ?? undefined);
	}, []);
	return session === undefined ? <span ref={place} /> : <TabsIn answer={answer} session={session} />;
}

const READ = ["answers"] as const;

function TabsIn({ session, answer }: { readonly session: string; readonly answer: string }) {
	// Cast: Roam writes its session's id there.
	const hold = useHeld(NamedInChat, { session: session as never }, READ);
	const named =
		hold.kind === "ready" ? hold.held.data.answers.find((each) => each.answer === answer)?.named : undefined;
	if (named === undefined || named.length === 0) return null;
	return (
		<div className={styles.row} data-open-tabs-named="">
			{named.map((each) => (
				<OneNamed key={each.id} {...each} />
			))}
		</div>
	);
}

function OneNamed({ id, name, trouble }: Named) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	const parts = useRegistry(SessionParts);
	const open = trouble === null && parts !== undefined ? openerOf(id, parts) : undefined;
	if (open === undefined || side === undefined) return trouble === null ? null : <Text>{t("cantOpen", name)}</Text>;
	return (
		<Button
			aria-label={t("bringForward", name)}
			density="compact"
			hierarchy="secondary"
			onClick={() => open(side, { focus: true })}
		>
			{name}
		</Button>
	);
}
