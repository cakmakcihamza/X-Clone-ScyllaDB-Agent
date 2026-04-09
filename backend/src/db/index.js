const { Client } = require('cassandra-driver');
const fs = require('fs');
const path = require('path');

const client = new Client({
  contactPoints: [process.env.SCYLLA_HOSTS || '127.0.0.1'],
  localDataCenter: 'datacenter1',
  keyspace: 'system'
});

const connectAndMigrate = async () => {
  try {
    await client.connect();
    console.log('Connected to ScyllaDB (system).');

    // Try finding schema.cql in a few possible places
    const possiblePaths = [
      path.join(__dirname, '../../schema.cql'),
      path.join(process.cwd(), 'schema.cql'),
      path.join(process.cwd(), '../schema.cql')
    ];
    
    let schemaPath = null;
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        schemaPath = p;
        break;
      }
    }

    if (!schemaPath) {
      throw new Error('schema.cql not found!');
    }

    const schema = fs.readFileSync(schemaPath, 'utf8');
    
    // Remove lines that START with '--'
    const cleanedSchema = schema.split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n');

    const statements = cleanedSchema
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0);

    for (const statement of statements) {
      await client.execute(statement);
    }
    console.log('Migration completed.');

    client.keyspace = process.env.SCYLLA_KEYSPACE || 'xclone';
    await client.connect();
    console.log('Connected to xclone keyspace.');
  } catch (error) {
    console.error('Migration error', error);
    process.exit(1);
  }
};

module.exports = { client, connectAndMigrate };
