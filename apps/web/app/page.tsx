import fixtures from "../../../contracts/fixtures/http.json";

export default function Home() {
  return (
    <main>
      <h1>Lock-In</h1>
      <p>Test USDC · Devnet</p>
      <h2>{fixtures.course.response.body.title}</h2>
      <p>{fixtures.course.response.body.description}</p>
      <p>Local simulation</p>
    </main>
  );
}
