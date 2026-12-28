import type { Basket, Question } from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { delay, genId, maybeThrowError } from "../domain-shared.js";

interface BasketAudience {
  classIds?: string[];
  studentIds?: string[];
}

export const basketService = {
  async listBaskets(teacherId: string): Promise<Basket[]> {
    await delay(200);
    return db
      .read("baskets")
      .filter((b) => b.teacherId === teacherId)
      .sort((a, b) => {
        if (a.isDefault && !b.isDefault) return -1;
        if (!a.isDefault && b.isDefault) return 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  },

  async getBasket(id: string): Promise<Basket | null> {
    await delay(150);
    return db.read("baskets").find((b) => b.id === id) || null;
  },

  async getDefaultBasket(teacherId: string): Promise<Basket | null> {
    await delay(100);
    return db.read("baskets").find((b) => b.teacherId === teacherId && b.isDefault) || null;
  },

  async setDefaultBasket(teacherId: string, basketId: string): Promise<void> {
    await delay(200);
    db.update("baskets", (list) =>
      list.map((b) =>
        b.teacherId === teacherId
          ? { ...b, isDefault: b.id === basketId }
          : b,
      ),
    );
  },

  async createBasket(
    teacherId: string,
    name: string,
    description?: string,
    isDefault = false,
    audience: BasketAudience = {},
  ): Promise<Basket> {
    await delay(300);
    maybeThrowError();
    const now = new Date().toISOString();
    const basket: Basket = {
      id: genId("bsk"),
      teacherId,
      name,
      description,
      questionIds: [],
      materialIds: [],
      classIds: Array.from(new Set(audience.classIds || [])),
      studentIds: Array.from(new Set(audience.studentIds || [])),
      isDefault,
      createdAt: now,
      updatedAt: now,
    };
    if (isDefault) {
      db.update("baskets", (list) =>
        list.map((b) => b.teacherId === teacherId ? { ...b, isDefault: false } : b),
      );
    }
    db.update("baskets", (list) => [...list, basket]);
    return basket;
  },

  async updateBasket(id: string, patch: Partial<Basket>): Promise<Basket> {
    await delay(200);
    const normalizedPatch: Partial<Basket> = {
      ...patch,
      ...(patch.classIds ? { classIds: Array.from(new Set(patch.classIds)) } : {}),
      ...(patch.studentIds ? { studentIds: Array.from(new Set(patch.studentIds)) } : {}),
    };
    let updated: Basket | null = null;
    db.update("baskets", (list) => {
      if (normalizedPatch.isDefault) {
        const target = list.find((b) => b.id === id);
        if (target) {
          list = list.map((b) =>
            b.teacherId === target.teacherId ? { ...b, isDefault: false } : b,
          );
        }
      }
      return list.map((b) => {
        if (b.id === id) {
          updated = { ...b, ...normalizedPatch, updatedAt: new Date().toISOString() };
          return updated;
        }
        return b;
      });
    });
    if (!updated) throw new Error("试题篮不存在");
    return updated;
  },

  async deleteBasket(id: string): Promise<void> {
    await delay(200);
    db.update("baskets", (list) => list.filter((b) => b.id !== id));
  },

  async addQuestion(basketId: string, questionId: string): Promise<void> {
    await delay(150);
    db.update("baskets", (list) =>
      list.map((b) =>
        b.id === basketId && !b.questionIds.includes(questionId)
          ? { ...b, questionIds: [...b.questionIds, questionId], updatedAt: new Date().toISOString() }
          : b,
      ),
    );
  },

  async addMaterial(basketId: string, materialId: string): Promise<void> {
    await delay(150);
    db.update("baskets", (list) =>
      list.map((b) =>
        b.id === basketId && !b.materialIds.includes(materialId)
          ? { ...b, materialIds: [...b.materialIds, materialId], updatedAt: new Date().toISOString() }
          : b,
      ),
    );
  },

  async addQuestionToDefault(teacherId: string, questionId: string): Promise<Basket | null> {
    await delay(200);
    const defaultBasket = db
      .read("baskets")
      .find((b) => b.teacherId === teacherId && b.isDefault);
    if (!defaultBasket) return null;
    if (!defaultBasket.questionIds.includes(questionId)) {
      db.update("baskets", (list) =>
        list.map((b) =>
          b.id === defaultBasket.id
            ? { ...b, questionIds: [...b.questionIds, questionId], updatedAt: new Date().toISOString() }
            : b,
        ),
      );
      return { ...defaultBasket, questionIds: [...defaultBasket.questionIds, questionId] };
    }
    return defaultBasket;
  },

  async listBasketsForQuestion(teacherId: string, questionId: string): Promise<Basket[]> {
    await delay(150);
    if (typeof teacherId !== "string" || typeof questionId !== "string" || !questionId.trim()) {
      return [];
    }
    return db
      .read("baskets")
      .filter((b: Basket) => b.teacherId === teacherId && (b.questionIds || []).includes(questionId))
      .sort((a: Basket, b: Basket) => {
        if (a.isDefault && !b.isDefault) return -1;
        if (!a.isDefault && b.isDefault) return 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  },

  async updateQuestionBaskets(
    teacherId: string,
    questionId: string,
    addBasketIds: string[],
    removeBasketIds: string[],
  ): Promise<{ addedBasketIds: string[]; removedBasketIds: string[] }> {
    await delay(200);
    maybeThrowError();
    if (typeof teacherId !== "string" || typeof questionId !== "string" || !questionId.trim()) {
      throw new Error("参数不合法");
    }
    const normalize = (value: unknown) => Array.isArray(value)
      ? Array.from(new Set(value.filter((id): id is string => typeof id === "string" && id.trim().length > 0)))
      : [];
    const adds = normalize(addBasketIds);
    const removes = normalize(removeBasketIds);
    if (adds.some((id) => removes.includes(id))) {
      throw new Error("参数不合法");
    }
    const question = (db.read("questions") as Question[] | undefined)?.find((item) => item.id === questionId);
    if (!question) throw new Error("题目不存在");
    if (question.teacherId !== teacherId && !question.isShared) {
      throw new Error("无权访问该资源");
    }
    const ownedBaskets = (db.read("baskets") as Basket[]).filter((b) => b.teacherId === teacherId);
    const ownedIds = new Set(ownedBaskets.map((b) => b.id));
    if ([...adds, ...removes].some((id) => !ownedIds.has(id))) {
      throw new Error("资源篮不存在或无权操作");
    }
    const addSet = new Set(adds);
    const removeSet = new Set(removes);
    const addedBasketIds: string[] = [];
    const removedBasketIds: string[] = [];
    if (adds.length || removes.length) {
      db.update("baskets", (list: Basket[]) => list.map((basket) => {
        if (basket.teacherId !== teacherId) return basket;
        const questionIds = basket.questionIds || [];
        const hasQuestion = questionIds.includes(questionId);
        const shouldAdd = addSet.has(basket.id) && !hasQuestion;
        const shouldRemove = removeSet.has(basket.id) && hasQuestion;
        if (!shouldAdd && !shouldRemove) return basket;
        if (shouldAdd) addedBasketIds.push(basket.id);
        if (shouldRemove) removedBasketIds.push(basket.id);
        return {
          ...basket,
          questionIds: shouldAdd ? [...questionIds, questionId] : questionIds.filter((id) => id !== questionId),
          updatedAt: new Date().toISOString(),
        };
      }));
    }
    return { addedBasketIds, removedBasketIds };
  },

  async addQuestionsToBasket(
    teacherId: string,
    basketId: string,
    questionIds: string[],
  ): Promise<{ addedQuestionIds: string[]; alreadyContainedQuestionIds: string[] }> {
    await delay(200);
    maybeThrowError();
    const ids = Array.isArray(questionIds)
      ? Array.from(new Set(questionIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)))
      : [];
    if (typeof teacherId !== "string" || typeof basketId !== "string" || ids.length === 0) {
      throw new Error("请至少选择一道题目和一个资源篮");
    }
    const basket = (db.read("baskets") as Basket[])
      .find((item) => item.id === basketId && item.teacherId === teacherId);
    if (!basket) throw new Error("资源篮不存在或无权操作");
    const questions = (db.read("questions") as Question[] | undefined) || [];
    for (const id of ids) {
      const question = questions.find((item) => item.id === id);
      if (!question) throw new Error("题目不存在");
      if (question.teacherId !== teacherId && !question.isShared) {
        throw new Error("无权访问该资源");
      }
    }
    const currentIds = basket.questionIds || [];
    const alreadyContainedQuestionIds = ids.filter((id) => currentIds.includes(id));
    const addedQuestionIds = ids.filter((id) => !currentIds.includes(id));
    if (addedQuestionIds.length > 0) {
      const updatedAt = new Date().toISOString();
      db.update("baskets", (list: Basket[]) => list.map((item) => item.id === basketId
        ? { ...item, questionIds: [...currentIds, ...addedQuestionIds], updatedAt }
        : item));
    }
    return { addedQuestionIds, alreadyContainedQuestionIds };
  },

  async removeQuestion(basketId: string, questionId: string): Promise<void> {
    await delay(150);
    db.update("baskets", (list) =>
      list.map((b) =>
        b.id === basketId
          ? {
              ...b,
              questionIds: b.questionIds.filter((id) => id !== questionId),
              updatedAt: new Date().toISOString(),
            }
          : b,
      ),
    );
  },

  async removeMaterial(basketId: string, materialId: string): Promise<void> {
    await delay(150);
    db.update("baskets", (list) =>
      list.map((b) =>
        b.id === basketId
          ? {
              ...b,
              materialIds: b.materialIds.filter((id) => id !== materialId),
              updatedAt: new Date().toISOString(),
            }
          : b,
      ),
    );
  },

  async moveQuestion(
    fromBasketId: string,
    toBasketId: string,
    questionId: string,
  ): Promise<void> {
    await delay(250);
    await this.removeQuestion(fromBasketId, questionId);
    await this.addQuestion(toBasketId, questionId);
  },
};
