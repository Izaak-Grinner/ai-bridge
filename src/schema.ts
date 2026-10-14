// 設定の項目 (スキーマ) の定義
//   アプリは「AI に触らせてよい項目」を宣言する。値の型はスキーマから推論される (StateOf)

export interface FieldBase {
  /** 画面での呼び名 (依頼文・結果の表示に使う) */
  label: string;
  /** AI 向けの補足 (いつ効くか、どう変わるか) */
  description?: string;
  /** URL で使える短い別名 */
  alias?: string;
}

export interface NumberField extends FieldBase {
  type: 'number';
  min?: number;
  max?: number;
  /** 刻み。指定すると値をこの刻みに丸める */
  step?: number;
  unit?: string;
}

export interface ChoiceField<V extends string = string> extends FieldBase {
  type: 'choice';
  /** 値 → 画面での呼び名 */
  values: Readonly<Record<V, string>>;
}

export interface StringField extends FieldBase {
  type: 'string';
  /** 最大の文字数 (コードポイント単位) */
  maxLength?: number;
  /** 空文字を受け付ける */
  allowEmpty?: boolean;
  /** 改行を受け付ける (URL では \n も改行にする) */
  multiline?: boolean;
}

export interface ColorField extends FieldBase {
  type: 'color';
}

export interface BooleanField extends FieldBase {
  type: 'boolean';
}

export interface CustomContext {
  /** いまの state */
  current: Readonly<Record<string, unknown>>;
  /** いまの state に、ここまでに検証した変更を重ねたもの (ほかの項目に合わせて検証するとき用) */
  draft: Readonly<Record<string, unknown>>;
  /** 丸めた・一部を捨てたなどを AI に伝える */
  warn(message: string): void;
  /** この値は使えないので無視する (warnings に入る) */
  reject(message: string): never;
}

export interface CustomField<T = unknown> extends FieldBase {
  type: 'custom';
  /** AI 向けの値の形の説明 (例: '{"文字": "#rrggbb"} か、i 番目の色の配列') */
  format: string;
  /** AI から来た値を検証して、state に入れる値にする。使えなければ ctx.reject() */
  normalize(raw: unknown, ctx: CustomContext): T;
  /** 同じ値か (既定は JSON で比べる) */
  equals?(a: T, b: T): boolean;
  /** 結果の表示用の文字列 (既定は JSON) */
  show?(value: T): string;
  /** AI に渡すときの形 (既定はそのまま)。undefined を返すと省く */
  export?(value: T): unknown;
  /** URL の値 (文字列) から変換する (既定は JSON なら JSON.parse、それ以外は文字列のまま) */
  fromQuery?(raw: string): unknown;
  /** URL に入れる文字列 (既定は JSON) */
  toQuery?(value: T): string;
}

export type Field = NumberField | ChoiceField | StringField | ColorField | BooleanField | CustomField<any>;
export type Fields = Record<string, Field>;

export type ValueOf<F> =
  F extends NumberField ? number
  : F extends ChoiceField<infer V> ? V
  : F extends StringField | ColorField ? string
  : F extends BooleanField ? boolean
  : F extends CustomField<infer T> ? T
  : never;

export interface ReconcileContext<St> {
  current: Readonly<St>;
  /** ここまでの変更 */
  changes: Readonly<Partial<St>>;
  /** current に changes を重ねたもの */
  draft: Readonly<St>;
  warn(message: string): void;
}

export interface Schema<F extends Fields = Fields> {
  fields: F;
  /**
   * 結びついていて、まとめて戻す項目 (例: 文字列と文字ごとの色)。
   * 取り消しのとき、グループのどれかが AI のあとに変えられていたら、グループごと戻さない
   */
  groups?: ReadonlyArray<ReadonlyArray<keyof F & string>>;
  /**
   * 項目ごとの検証のあとに呼ぶ。項目どうしの整合をとる追加の変更を返す
   * (例: 文字数が変わったら文字ごとの色を消す)
   */
  reconcile?(ctx: ReconcileContext<StateOfFields<F>>): Partial<StateOfFields<F>> | void;
}

/**
 * どんな項目のスキーマでも受け取るときの型。
 * Schema<具体的な項目> は reconcile の引数の型のため Schema<Fields> に代入できないので、reconcile だけ緩めている
 */
export interface AnySchema {
  fields: Fields;
  groups?: ReadonlyArray<ReadonlyArray<string>>;
  reconcile?(ctx: never): unknown;
}

export type StateOfFields<F extends Fields> = { [K in keyof F]: ValueOf<F[K]> };
export type StateOf<S extends AnySchema> = StateOfFields<S['fields']>;

/** スキーマを定義する (型推論のためのヘルパー。中身はそのまま返す) */
export function defineSchema<F extends Fields>(schema: Schema<F>): Schema<F> {
  return schema;
}

/** 項目を作るヘルパー (補完と型推論が効く) */
export const field = {
  number: (o: Omit<NumberField, 'type'>): NumberField => ({ type: 'number', ...o }),
  choice: <const V extends string>(o: Omit<ChoiceField<V>, 'type'>): ChoiceField<V> => ({ type: 'choice', ...o }),
  string: (o: Omit<StringField, 'type'>): StringField => ({ type: 'string', ...o }),
  color: (o: Omit<ColorField, 'type'>): ColorField => ({ type: 'color', ...o }),
  boolean: (o: Omit<BooleanField, 'type'>): BooleanField => ({ type: 'boolean', ...o }),
  custom: <T>(o: Omit<CustomField<T>, 'type'>): CustomField<T> => ({ type: 'custom', ...o }),
};

/** 別名 → 項目名 */
export function aliasMap(schema: AnySchema): Map<string, string> {
  const map = new Map<string, string>();
  for (const [key, f] of Object.entries(schema.fields)) if (f.alias) map.set(f.alias, key);
  return map;
}

/** 項目名か別名から項目名を返す。知らなければ null */
export function resolveKey(schema: AnySchema, name: string): string | null {
  if (Object.hasOwn(schema.fields, name)) return name;
  return aliasMap(schema).get(name) ?? null;
}
