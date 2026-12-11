"use strict";

const churchForm = document.querySelector("#create-church");
const stateField = churchForm.elements.namedItem("state_code");
const cityField = churchForm.elements.namedItem("city");
const cityStatus = document.querySelector("#municipality-status");
const createChurchButton = churchForm.querySelector("button[type=submit]");
let municipalities;

const municipalityCollator = new Intl.Collator("pt-BR", { sensitivity: "base" });

function refreshMunicipalities() {
  const available = municipalities?.[stateField.value] || [];
  cityField.replaceChildren(new Option("Selecione o município", ""));
  const sorted = [...available].sort((a, b) => municipalityCollator.compare(a[1], b[1]));
  sorted.forEach(([, name]) => cityField.add(new Option(name, name)));
  cityField.disabled = !available.length;
}

stateField.addEventListener("change", refreshMunicipalities);
churchForm.addEventListener("reset", () => queueMicrotask(refreshMunicipalities));

async function loadMunicipalities() {
  createChurchButton.disabled = true;
  cityStatus.textContent = "Carregando municípios…";
  try {
    const response = await fetch("/municipios-ibge.json", { cache: "force-cache" });
    if (!response.ok) throw new Error();
    municipalities = await response.json();
    stateField.replaceChildren(new Option("Selecione a UF", ""));
    Object.keys(municipalities).sort().forEach(uf => stateField.add(new Option(uf, uf)));
    stateField.disabled = false;
    refreshMunicipalities();
    createChurchButton.disabled = false;
    cityStatus.textContent = "";
  } catch {
    cityStatus.textContent = "Não foi possível carregar os municípios. Atualize a página para tentar novamente.";
  }
}
loadMunicipalities();
