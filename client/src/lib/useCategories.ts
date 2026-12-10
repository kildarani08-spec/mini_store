import { useEffect, useState } from "react";
import { apiRequest } from "./api";

// Shared hook: loads categories once → list + { id: name } lookup
export function useCategories() {
  const [categories, setCategories] = useState<any[]>([]);

  useEffect(function () {
    apiRequest("/categories")
      .then(function (data) {
        setCategories(data.categories);
      })
      .catch(function () {
        setCategories([]);
      });
  }, []);

  const names: Record<number, string> = {};
  for (let i = 0; i < categories.length; i++) {
    names[categories[i].id] = categories[i].name;
  }

  return { categories: categories, names: names };
}