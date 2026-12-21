// Material do treino. Português com acentos: quem decide se dá para digitar é o layout do
// sistema (teclas mortas). Onde não dá, o treino tira os acentos da palavra.
export const WORDS = {
  pt: "que não para com uma por mais como mas foi ele tem seu sua ser quando muito nos já eu também só pelo pela até isso ela entre depois sem mesmo aos seus quem nas me esse eles você essa num nem suas meu minha numa pelos elas qual lhe deles essas esses pelas este dele tu te vocês vos lhes meus minhas teu tua nosso nossa dela delas esta estes estas aquele aquela aquilo estou estamos estão estive esteve casa tempo coisa vida dia mundo ano vez homem parte lugar trabalho mão caso olho ponto grupo forma lado água nome noite terra cidade amigo porta livro carro mesa rua sol lua mar rio flor cor som luz fogo vento pedra ferro ouro papel tecla teclado código é está são então ação coração nós três mês país número família história fácil difícil além alguém manhã amanhã irmão pão avó avô cabeça força preço começo serviço atenção função opção questão português café às lá".split(" "),
  en: "the of and to in is you that it he was for on are as with his they at be this have from or one had by word but not what all were we when your can said there use an each which she do how their if will up other about out many then them these so some her would make like him into time has look two more write go see number no way could people my than first water been call who oil its now find long down day did get come made may part over new sound take only little work know place year live me back give most very after thing our just name good sentence man think say great where help through much before line right too mean old any same tell boy follow came want show also around form three small set put end does another well large must big even such because turn here why ask went men read need land different home us move try kind hand picture again change off play spell air away animal house point page letter mother answer found study still learn should key board code".split(" "),
};

// Peças com número e símbolo: é onde teclado pequeno (layers) mais exige treino.
export const SYMBOL_TOKENS = [
  "42", "1984", "3.14", "100%", "#1", "$25", "7+3=10", "9-4", "6*8", "12/4", "x=1", "a+b", "i++", "n-1", "(ok)", "[0]", "{id}",
  "a[i]", "f(x)", "<b>", "a&&b", "a||b", "!ok", "a==b", "a!=b", "x>=0", "y<=9", "key:val", "user@mail", "path/to", "~/dev", "--help",
  "-la", "\"oi\"", "'a'", "`cmd`", "fim;", "um,dois", "a_b", "a|b", "x^2", "ok?", "sim!", "50%", "1:1", "(a,b)", "[1,2,3]", "{a:1}",
];

export const CODE_LINES = [
  "const x = arr[0];", "if (a && b) { return a + b; }", "for (let i = 0; i < n; i++) {}", "x = {\"key\": [1, 2, 3]}",
  "git commit -m \"fix: typo\"", "cd ~/dev && ls -la | grep .js", "print(f\"{name}: {value}\")", "let total = price * qty - 10;",
  "while (i >= 0) { i -= 1; }", "export default function main() {}", "a = b ? c : d;", "echo $HOME > out.txt",
  "items.map((x) => x * 2)", "def add(a, b): return a + b", "npm run build && npm test", "user@host:~$ make all",
];
